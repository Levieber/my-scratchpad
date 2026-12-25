// Files being sent in parts: which parts have arrived. The file's own row is files.ts's, made before
// the first part and finished after the last.
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { partsOf } from "@/modules/files/domain/files";
import { UploadNotFound } from "@/shared/storage/errors";
import { run } from "@/shared/storage/sql";

const UNDER_WAY = "part_bytes IS NOT NULL AND stored_at IS NULL AND removed_at IS NULL";

export const makeUploads = (sql: SqlClient.SqlClient, userId: string) => {
  const underWay = sql.literal(UNDER_WAY);
  return {
    upload: (id: string) =>
      run(
        Effect.gen(function* () {
          const [row] = yield* sql<{
            id: string;
            name: string;
            bytes: number;
            part_bytes: number;
            sha256: string;
          }>`SELECT id, name, bytes, part_bytes, sha256 FROM files
            WHERE id = ${id} AND owner_id = ${userId} AND ${underWay}`;
          if (!row) return yield* new UploadNotFound({ id });
          const parts = yield* sql<{ part: number }>`SELECT part FROM file_parts
            WHERE owner_id = ${userId} AND file_id = ${id}`;
          const arrived = new Set(parts.map(({ part }) => part));
          const missing = Array.from({ length: partsOf(row.bytes, row.part_bytes) }, (_, n) => n);
          return { ...row, missing: missing.filter((n) => !arrived.has(n)) };
        }),
      ),

    /** A part is in the bucket. The day an unfinished upload is kept starts over. */
    recordPart: (id: string, part: number) =>
      run(
        Effect.gen(function* () {
          const rows = yield* sql`UPDATE files SET unused_at = NULL
            WHERE id = ${id} AND owner_id = ${userId} AND ${underWay} RETURNING id`;
          if (!rows.length) return yield* new UploadNotFound({ id });
          yield* sql`INSERT INTO file_parts ${sql.insert({ owner_id: userId, file_id: id, part })}
            ON CONFLICT DO NOTHING`;
          return undefined;
        }).pipe(sql.withTransaction),
      ),

    /** These are to be sent again. */
    forgetParts: (id: string, parts: readonly number[]) =>
      run(
        Effect.asVoid(sql`DELETE FROM file_parts
          WHERE owner_id = ${userId} AND file_id = ${id} AND ${sql.in("part", parts)}`),
      ),
  };
};

/** Every account's, to tell the parts in the bucket that are still wanted. */
export const makeUploadsUnderWay = (sql: SqlClient.SqlClient) => ({
  uploadsUnderWay: run(
    Effect.map(
      sql<{ user_id: string; id: string }>`SELECT owner_id AS user_id, id FROM files
        WHERE ${sql.literal(UNDER_WAY)}`,
      (rows) => [...rows],
    ),
  ),
});
