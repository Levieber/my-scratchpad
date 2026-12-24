import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

// The trash as a whole: what is in it, and deleting what has been there past its days. Moving one
// note or view in and out is in notes.ts and views.ts.
import { SERVER_AUTHOR } from "@/modules/activity/domain/activity";
import type { ActivityLog } from "@/modules/activity/storage/activity";
import type { TrashedNote } from "@/modules/notes/domain/trash";
import { purgeAt, TRASH_DAYS } from "@/modules/notes/domain/trash";
import { nowIso, run } from "@/shared/storage/sql";

export const makeTrash = (sql: SqlClient.SqlClient, userId: string, activity: ActivityLog) => ({
  /** The notes in the trash, the latest deleted first. */
  trashedNotes: run(
    Effect.map(
      sql<{
        id: string;
        title: string;
        tags: string;
        updated_at: string;
        deleted_at: string;
      }>`SELECT id, title, tags, updated_at, deleted_at FROM notes
         WHERE owner_id = ${userId} AND deleted_at IS NOT NULL ORDER BY deleted_at DESC, rowid DESC`,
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
      const notes = yield* sql<{
        id: string;
      }>`DELETE FROM notes WHERE owner_id = ${userId} AND deleted_at <= ${before} RETURNING id`;
      const views = yield* sql<{
        id: string;
      }>`DELETE FROM views WHERE owner_id = ${userId} AND deleted_at <= ${before} RETURNING id`;
      const now = yield* nowIso;
      for (const n of notes)
        yield* activity.append({
          created_at: now,
          author: SERVER_AUTHOR,
          action: "note.purge",
          target: n.id,
        });
      for (const v of views)
        yield* activity.append({
          created_at: now,
          author: SERVER_AUTHOR,
          action: "view.purge",
          target: v.id,
        });
      return { notes: notes.length, views: views.length };
    }).pipe(sql.withTransaction),
  ),
});
