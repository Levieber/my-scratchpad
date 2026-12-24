// Pinned notes: the few the home page shows above the list, in the order they were pinned.
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import type { ActivityLog } from "@/modules/activity/storage/activity";
import { MAX_PINS } from "@/modules/notes/domain/pins";
import { NoteNotFound, PinLimit } from "@/shared/storage/errors";
import { nowIso, run } from "@/shared/storage/sql";

import { ALIVE, decodeNote, NOTE_COLUMNS } from "./rows";

export const makePins = (sql: SqlClient.SqlClient, userId: string, activity: ActivityLog) => {
  /**
   * Pinning a pinned note changes nothing ("skipped"), so a retried request can't hit the limit. A
   * note in the trash keeps its pin for when it is restored, but neither shows nor counts.
   */
  const insertPin = (
    id: string,
    pinnedAt?: string,
    { trash = false, author }: { trash?: boolean; author?: string } = {},
  ) =>
    Effect.gen(function* () {
      const alive = sql.literal(trash ? "" : "AND deleted_at IS NULL");
      const note =
        yield* sql`SELECT 1 FROM notes WHERE id = ${id} AND owner_id = ${userId} ${alive}`;
      if (!note.length) return yield* new NoteNotFound({ id });
      if ((yield* sql`SELECT 1 FROM pins WHERE note_id = ${id}`).length) return "skipped";
      const pinned = yield* sql`
        SELECT 1 FROM pins JOIN notes n ON n.id = pins.note_id
        WHERE n.owner_id = ${userId} AND ${sql.literal(ALIVE)}`;
      if (pinned.length >= MAX_PINS) return yield* new PinLimit({ max: MAX_PINS });
      const now = yield* nowIso;
      yield* sql`INSERT INTO pins ${sql.insert({ note_id: id, pinned_at: pinnedAt ?? now })}`;
      if (author !== undefined)
        yield* activity.append({ created_at: now, author, action: "note.pin", target: id });
      return "created";
    }).pipe(sql.withTransaction);

  return {
    // The row id breaks a tie between pins made at the same moment, as an import makes them.
    pins: run(
      Effect.flatMap(
        sql`SELECT ${sql.literal(NOTE_COLUMNS)} FROM pins p JOIN notes n ON n.id = p.note_id
            WHERE n.owner_id = ${userId} AND ${sql.literal(ALIVE)} ORDER BY p.pinned_at, p.rowid`,
        (rows) => Effect.forEach(rows, decodeNote),
      ),
    ),

    /** The pins as written to an export: which note, and when. */
    pinRows: run(
      sql<{
        note_id: string;
        pinned_at: string;
      }>`SELECT p.note_id, p.pinned_at FROM pins p JOIN notes n ON n.id = p.note_id
         WHERE n.owner_id = ${userId} ORDER BY p.pinned_at, p.rowid`,
    ).pipe(Effect.map((rows) => [...rows])),

    pin: (id: string, author = "human") => run(Effect.asVoid(insertPin(id, undefined, { author }))),

    /** A pin from an export, with the date it was pinned, on a note in the trash too. */
    importPin: (id: string, pinnedAt?: string, { author }: { author?: string } = {}) =>
      run(insertPin(id, pinnedAt, { trash: true, ...(author !== undefined && { author }) })),

    /** Unpinning a note that isn't pinned succeeds; only a note that doesn't exist fails. */
    unpin: (id: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const note =
            yield* sql`SELECT 1 FROM notes WHERE id = ${id} AND owner_id = ${userId} AND deleted_at IS NULL`;
          if (!note.length) yield* new NoteNotFound({ id });
          else {
            const removed = yield* sql`DELETE FROM pins WHERE note_id = ${id} RETURNING note_id`;
            if (removed.length)
              yield* activity.append({
                created_at: yield* nowIso,
                author,
                action: "note.unpin",
                target: id,
              });
          }
        }).pipe(sql.withTransaction),
      ),
  };
};
