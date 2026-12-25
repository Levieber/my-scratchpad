// What becomes of the files nothing mentions: listed for a while, then hidden, then deleted
// (docs/storage.md, "Unused files"). Deleting is in steps, since the bytes are in the bucket: a
// file whose bytes are going has `removed_at` and no `stored_at`, and its row goes after them.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { mentionedIn, UNUSED_DAYS } from "@/modules/files/domain/files";
import { run } from "@/shared/storage/sql";

const DAY = 24 * 60 * 60 * 1000;
/** An upload that hasn't ended by then never will. */
const UPLOAD_GIVEN_UP = DAY;

const at = (ms: number) => new Date(ms).toISOString();

type Row = {
  id: string;
  stored_at: string | null;
  unused_at: string | null;
  removed_at: string | null;
};

export const makeFileCleanUp = (sql: SqlClient.SqlClient, userId: string) => ({
  /**
   * Hides what has gone unmentioned for UNUSED_DAYS and brings back what is mentioned again, by a
   * note, one in the trash or a saved version of either. `erase` is what is to leave the bucket:
   * files hidden before `erasableBefore`, and uploads that never ended.
   */
  sweepFiles: (erasableBefore: string) =>
    run(
      Effect.gen(function* () {
        const files = yield* sql<Row>`SELECT id, stored_at, unused_at, removed_at FROM files
          WHERE owner_id = ${userId}`;
        if (!files.length) return { removed: 0, erase: [] as string[] };
        const texts = yield* sql<{ text: string }>`
          SELECT title || ' ' || body AS text FROM notes
            WHERE owner_id = ${userId} AND instr(title || ' ' || body, '/api/files/')
          UNION ALL
          SELECT r.title || ' ' || r.body FROM note_revisions r JOIN notes n ON n.id = r.note_id
            WHERE n.owner_id = ${userId} AND instr(r.title || ' ' || r.body, '/api/files/')`;
        const mentioned = mentionedIn(texts.map(({ text }) => text));
        const now = yield* Clock.currentTimeMillis;
        const erase: string[] = [];
        let removed = 0;
        const set = (id: string, change: Partial<Row>) =>
          sql`UPDATE files SET ${sql.update(change)} WHERE id = ${id} AND owner_id = ${userId}`;

        for (const { id, stored_at, unused_at, removed_at } of files) {
          if (stored_at && mentioned(id)) {
            if (unused_at || removed_at) yield* set(id, { unused_at: null, removed_at: null });
          } else if (removed_at) {
            if (stored_at && removed_at >= erasableBefore) continue;
            if (stored_at) yield* set(id, { stored_at: null });
            erase.push(id);
          } else if (!unused_at) yield* set(id, { unused_at: at(now) });
          else if (unused_at <= at(now - (stored_at ? UNUSED_DAYS * DAY : UPLOAD_GIVEN_UP))) {
            yield* set(id, { removed_at: at(now) });
            if (stored_at) removed++;
            else erase.push(id);
          }
        }
        return { removed, erase };
      }).pipe(sql.withTransaction),
    ),

  /** Its bytes are out of the bucket. */
  forgetFile: (id: string) =>
    run(
      Effect.asVoid(sql`DELETE FROM files WHERE id = ${id} AND owner_id = ${userId}
        AND stored_at IS NULL AND removed_at IS NOT NULL`),
    ),
});

/** The erased accounts whose files are still to leave the bucket. */
export const makeFileDeletions = (sql: SqlClient.SqlClient) => ({
  pendingFileDeletions: run(
    Effect.map(
      // Never an account there is, whatever the queue says.
      sql<{ user_id: string; requested_at: string }>`SELECT user_id, requested_at
        FROM file_deletions WHERE user_id NOT IN (SELECT id FROM users) ORDER BY requested_at`,
      (rows) => [...rows],
    ),
  ),
  clearFileDeletion: (userId: string) =>
    run(Effect.asVoid(sql`DELETE FROM file_deletions WHERE user_id = ${userId}`)),
});
