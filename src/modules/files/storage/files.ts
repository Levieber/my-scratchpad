// The files of an account's notes: what each is. Its bytes are in the bucket
// (files/server/file-routes.ts).
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { FileExists, FileLeaving, FileNotFound, FileQuotaReached } from "@/shared/storage/errors";
import { nowIso, run } from "@/shared/storage/sql";

type FileRow = { id: string; name: string; type: string; bytes: number; created_at: string };
/** Without `created_at` it is a new file; a restored one keeps when it was added. */
export type NewFile = Omit<FileRow, "created_at"> & { sha256: string; created_at?: string };

const COLUMNS = "id, name, type, bytes, created_at";

export const makeFiles = (sql: SqlClient.SqlClient, userId: string) => {
  const columns = sql.literal(COLUMNS);
  /** Its bytes have arrived, and it isn't hidden for being unused (clean-up.ts). */
  const here = sql.literal("stored_at IS NOT NULL AND removed_at IS NULL");
  const used = Effect.map(
    // A file on its way counts, so uploads sent together can't pass the quota together.
    sql<{ used: number }>`SELECT COALESCE(SUM(bytes), 0) AS used FROM files
      WHERE owner_id = ${userId} AND removed_at IS NULL`,
    ([row]) => row?.used ?? 0,
  );

  return {
    files: run(
      Effect.map(
        sql<FileRow>`SELECT ${columns} FROM files
          WHERE owner_id = ${userId} AND ${here} ORDER BY created_at DESC, id`,
        (rows) => [...rows],
      ),
    ),

    /** What an archive says of each file, oldest first. */
    archivedFiles: Effect.map(
      sql<FileRow & { sha256: string }>`SELECT ${columns}, sha256 FROM files
        WHERE owner_id = ${userId} AND ${here} ORDER BY created_at, id`,
      (rows) => [...rows],
    ),

    fileBytesUsed: run(used),

    file: (id: string) =>
      run(
        Effect.gen(function* () {
          const [row] = yield* sql<FileRow>`SELECT ${columns} FROM files
            WHERE id = ${id} AND owner_id = ${userId} AND ${here}`;
          return row ?? (yield* new FileNotFound({ id }));
        }),
      ),

    /**
     * Takes the id and the room before the bytes are sent to the bucket; until `finishFile`, no
     * read shows it. Asked again with the same bytes it answers the same file, so an upload whose
     * answer was lost is safe to repeat; a file hidden for being unused is back. `stored` says
     * there is nothing left to send.
     */
    reserveFile: (file: NewFile, quotaBytes: number) =>
      run(
        Effect.gen(function* () {
          const [held] = yield* sql<
            FileRow & { sha256: string; stored_at: string | null; removed_at: string | null }
          >`SELECT ${columns}, sha256, stored_at, removed_at FROM files
            WHERE id = ${file.id} AND owner_id = ${userId}`;
          if (held) {
            const { sha256, stored_at, removed_at, ...row } = held;
            if (removed_at && !stored_at) return yield* new FileLeaving({ id: file.id });
            if (sha256 !== file.sha256) return yield* new FileExists({ id: file.id });
            if (removed_at && (yield* used) + row.bytes > quotaBytes)
              return yield* new FileQuotaReached({ quota: quotaBytes });
            yield* sql`UPDATE files SET unused_at = NULL, removed_at = NULL
              WHERE id = ${file.id} AND owner_id = ${userId}`;
            return { file: row satisfies FileRow, stored: stored_at !== null };
          }
          const [stray] = yield* sql`SELECT 1 FROM stray_files
            WHERE id = ${file.id} AND user_id = ${userId} AND leaving = 1`;
          if (stray) return yield* new FileLeaving({ id: file.id });
          if ((yield* used) + file.bytes > quotaBytes)
            return yield* new FileQuotaReached({ quota: quotaBytes });
          const created_at = file.created_at ?? (yield* nowIso);
          yield* sql`INSERT INTO files ${sql.insert({ ...file, owner_id: userId, created_at })}`;
          const { sha256: _, ...row } = file;
          return { file: { ...row, created_at } satisfies FileRow, stored: false };
        }).pipe(sql.withTransaction),
      ),

    /** Its bytes are in the bucket. False when its place was given up meanwhile. */
    finishFile: ({ id, sha256 }: Pick<NewFile, "id" | "sha256">) =>
      run(
        Effect.gen(function* () {
          const now = yield* nowIso;
          const rows = yield* sql`UPDATE files SET stored_at = COALESCE(stored_at, ${now})
            WHERE id = ${id} AND owner_id = ${userId} AND sha256 = ${sha256}
              AND removed_at IS NULL RETURNING id`;
          return rows.length > 0;
        }),
      ),

    /** Gives back the id and the room of a file whose bytes never reached the bucket. */
    dropUnstoredFile: ({ id, sha256 }: Pick<NewFile, "id" | "sha256">) =>
      run(
        Effect.asVoid(sql`DELETE FROM files WHERE id = ${id} AND owner_id = ${userId}
          AND sha256 = ${sha256} AND stored_at IS NULL AND removed_at IS NULL`),
      ),
  };
};
