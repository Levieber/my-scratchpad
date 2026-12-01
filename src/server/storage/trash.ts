// The trash as a whole: what is in it, and deleting what has been there past its days. Moving one
// note or view in and out is in notes.ts and views.ts.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import type { TrashedNote } from "@/shared/trash";
import { purgeAt, TRASH_DAYS } from "@/shared/trash";

import { run } from "./sql";

export const makeTrash = (sql: SqlClient.SqlClient) => ({
  /** The notes in the trash, the latest deleted first. */
  trashedNotes: run(
    Effect.map(
      sql<{
        id: string;
        title: string;
        kind: TrashedNote["kind"];
        tags: string;
        updated_at: string;
        deleted_at: string;
      }>`SELECT id, title, kind, tags, updated_at, deleted_at FROM notes
         WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, rowid DESC`,
      (rows) =>
        rows.map((r): TrashedNote => ({
          ...r,
          tags: JSON.parse(r.tags) as string[],
          purge_at: purgeAt(r.deleted_at),
        })),
    ),
  ),

  /**
   * Deletes for good what went to the trash more than TRASH_DAYS ago: notes with their history,
   * and views. Succeeds with how many of each.
   */
  purgeExpired: run(
    Effect.gen(function* () {
      const before = new Date(
        (yield* Clock.currentTimeMillis) - TRASH_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();
      const notes = yield* sql`DELETE FROM notes WHERE deleted_at <= ${before} RETURNING id`;
      const views = yield* sql`DELETE FROM views WHERE deleted_at <= ${before} RETURNING id`;
      return { notes: notes.length, views: views.length };
    }).pipe(sql.withTransaction),
  ),
});
