// What uses each file, for a person to see before the clean-up acts on it (clean-up.ts), and
// deleting one without waiting for that.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { filePath, mentionedIn, UNUSED_DAYS } from "@/modules/files/domain/files";
import type { FileUse } from "@/modules/files/domain/schemas";
import { FileInUse, FileNotFound } from "@/shared/storage/errors";
import { nowIso, run } from "@/shared/storage/sql";

import type { FileRow } from "./files";

type Mention = { id: string; title: string; deleted_at: string | null; text: string };

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** The texts that mention any file: the notes, those in the trash included, and their versions. */
export const makeMentions = (sql: SqlClient.SqlClient, userId: string) => ({
  inNotes: sql<Mention>`SELECT id, title, deleted_at, title || ' ' || body AS text FROM notes
    WHERE owner_id = ${userId} AND instr(title || ' ' || body, '/api/files/')
    ORDER BY updated_at DESC, id`,
  inVersions: sql<Mention>`SELECT n.id, n.title, n.deleted_at, r.title || ' ' || r.body AS text
    FROM note_revisions r JOIN notes n ON n.id = r.note_id
    WHERE n.owner_id = ${userId} AND instr(r.title || ' ' || r.body, '/api/files/')
    ORDER BY n.updated_at DESC, n.id`,
});

export const makeFileUse = (sql: SqlClient.SqlClient, userId: string) => {
  const mentions = makeMentions(sql, userId);
  return {
    /** Every file that opens, newest first, with its uses; without any, when it is to be hidden. */
    files: run(
      Effect.gen(function* () {
        const rows = yield* sql<FileRow & { unused_at: string | null }>`
          SELECT id, name, type, bytes, created_at, unused_at FROM files
          WHERE owner_id = ${userId} AND stored_at IS NOT NULL AND removed_at IS NULL
          ORDER BY created_at DESC, id`;
        const uses = new Map<string, FileUse[]>(rows.map(({ id }) => [id, []]));
        const count = (found: readonly Mention[], among: readonly string[], version: boolean) => {
          for (const { id: note, title, deleted_at, text } of found) {
            const where = deleted_at ? "trash" : version ? "history" : "note";
            for (const id of among.filter(mentionedIn([text]))) {
              const its = uses.get(id)!;
              if (!its.some((use) => use.id === note)) its.push({ id: note, title, where });
            }
          }
        };
        const unused = () => [...uses].flatMap(([id, its]) => (its.length ? [] : [id]));
        if (rows.length) count(yield* mentions.inNotes, [...uses.keys()], false);
        // A note's versions are far more text than the notes, so they are read only when needed.
        if (unused().length) count(yield* mentions.inVersions, unused(), true);
        // Until the clean-up, which is hourly, has marked it: the same answer all hour.
        const marked = Math.floor((yield* Clock.currentTimeMillis) / HOUR) * HOUR;
        return rows.map(({ unused_at, ...file }) => {
          const used_in = uses.get(file.id)!;
          const since = unused_at ? Date.parse(unused_at) : marked;
          const remove_at = used_in.length
            ? null
            : new Date(since + UNUSED_DAYS * DAY).toISOString();
          return { ...file, used_in, remove_at };
        });
      }).pipe(sql.withTransaction),
    ),

    /** Hidden for being unused, their bytes still in the bucket; the latest first. */
    removedFiles: run(
      Effect.map(
        sql<FileRow & { removed_at: string }>`
          SELECT id, name, type, bytes, created_at, removed_at FROM files
          WHERE owner_id = ${userId} AND stored_at IS NOT NULL AND removed_at IS NOT NULL
          ORDER BY removed_at DESC, id`,
        (rows) => [...rows],
      ),
    ),

    /**
     * Marks a file, hidden or not, as leaving the bucket, unless a note outside the trash mentions
     * it. The row stays for the clean-up to forget: until then the id is refused, so a clean-up
     * already under way can't take the bytes of a new file with the same id.
     */
    deleteFile: (id: string) =>
      run(
        Effect.gen(function* () {
          const [file] = yield* sql`SELECT 1 FROM files
            WHERE id = ${id} AND owner_id = ${userId} AND stored_at IS NOT NULL`;
          if (!file) yield* new FileNotFound({ id });
          const [note] = yield* sql`SELECT 1 FROM notes WHERE owner_id = ${userId}
            AND deleted_at IS NULL AND instr(title || ' ' || body, ${filePath(id)}) LIMIT 1`;
          if (note) yield* new FileInUse({ id });
          yield* sql`UPDATE files SET stored_at = NULL, removed_at = ${yield* nowIso}
            WHERE id = ${id} AND owner_id = ${userId}`;
        }).pipe(sql.withTransaction),
      ),
  };
};
