// Files in the bucket that no row of `files` knows, whoever's: since when, and which are to go.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { STRAY_DAYS } from "@/modules/files/domain/files";
import { run } from "@/shared/storage/sql";

type Stray = { user_id: string; id: string };

export const makeStrayFiles = (sql: SqlClient.SqlClient) => {
  const known = sql.literal(
    `EXISTS (SELECT 1 FROM files f WHERE f.owner_id = stray_files.user_id AND f.id = stray_files.id)`,
  );
  return {
    /**
     * Takes every file the bucket was just seen to hold, and answers the strays that have been so
     * for STRAY_DAYS, or were already being deleted. One that got its row, or left, is forgotten.
     */
    sweepStrays: (kept: readonly Stray[]) =>
      run(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const seen_at = new Date(now).toISOString();
          const before = new Date(now - STRAY_DAYS * 24 * 60 * 60 * 1000).toISOString();
          const files = JSON.stringify(kept);
          yield* sql`INSERT INTO stray_files (user_id, id, seen_at)
            SELECT value ->> 'user_id', value ->> 'id', ${seen_at} FROM json_each(${files})
            WHERE true ON CONFLICT DO NOTHING`;
          yield* sql`DELETE FROM stray_files WHERE ${known} OR (user_id, id) NOT IN
            (SELECT value ->> 'user_id', value ->> 'id' FROM json_each(${files}))`;
          const due = yield* sql<Stray>`SELECT user_id, id FROM stray_files
            WHERE leaving = 1 OR seen_at <= ${before} ORDER BY user_id, id`;
          return [...due];
        }).pipe(sql.withTransaction),
      ),

    /** Refuses its id to uploads and imports until `forgetStray`; false once a row has it. */
    claimStray: (userId: string, id: string) =>
      run(
        Effect.map(
          sql`UPDATE stray_files SET leaving = 1
            WHERE user_id = ${userId} AND id = ${id} AND NOT ${known} RETURNING id`,
          (rows) => rows.length > 0,
        ),
      ),

    forgetStray: (userId: string, id: string) =>
      run(Effect.asVoid(sql`DELETE FROM stray_files WHERE user_id = ${userId} AND id = ${id}`)),
  };
};
