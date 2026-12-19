// A note's history: what is recorded when it changes, and how it is read back.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import { diffStats } from "@/shared/diff/lines";
import { type Note, withoutBody } from "@/shared/domain";
import { kindOf } from "@/shared/reference";

import { RevisionNotFound } from "./errors";
import { WritingFrom } from "./origin";
import { decodeRevision, decodeTagRevision, type TagRevision } from "./rows";
import { run } from "./sql";

/** How long after a revision further saves by the same author, from the same place, still belong to it. */
export const REVISION_WINDOW_MS = 5 * 60_000;

/** Notes asked for in one statement: well under what a database takes as parameters. */
const IN_AT_ONCE = 10_000;

type Content = Pick<Note, "title" | "body" | "tags">;

// What a revision records; pinning is a view setting, not an edit.
export const sameContent = (a: Content, b: Content) =>
  a.title === b.title && a.body === b.body && JSON.stringify(a.tags) === JSON.stringify(b.tags);

const revisionRows = (rows: readonly unknown[]) =>
  Effect.map(Effect.forEach(rows, decodeRevision), (all) => all.map(withoutBody));
const firstRevision = (rows: readonly unknown[]) =>
  rows[0] ? Effect.map(decodeRevision(rows[0]), Option.some) : Effect.succeed(Option.none());

export const makeRevisions = (sql: SqlClient.SqlClient) => {
  /**
   * Adds `note`'s content to its history, or folds it into the latest revision when the same
   * author saved within the window from the same client and caller: a revision never says it came
   * from one place and holds what was written from another. A folded revision that ends up equal to the one before it
   * (an edit typed and then undone) is dropped.
   */
  const record = Effect.fnUntraced(function* (
    note: Note,
    author: string,
    options: { fold?: boolean } = {},
  ) {
    const { client, caller } = yield* WritingFrom;
    const rows =
      yield* sql`SELECT * FROM note_revisions WHERE note_id = ${note.id} ORDER BY id DESC LIMIT 2`;
    const [last, before] = yield* Effect.forEach(rows, decodeRevision);
    const fold =
      options.fold !== false &&
      last?.author === author &&
      last.client === client &&
      last.caller === caller &&
      Date.parse(note.updated_at) - Date.parse(last.updated_at) < REVISION_WINDOW_MS;
    const previous = fold ? before : last;
    if (fold && previous && sameContent(previous, note)) {
      yield* sql`DELETE FROM note_revisions WHERE id = ${last.id}`;
      return { kind: "dropped", id: last.id };
    }
    const content = {
      title: note.title,
      body: note.body,
      tags: JSON.stringify(note.tags),
      kind: kindOf(note.tags),
      updated_at: note.updated_at,
      ...diffStats(previous?.body ?? "", note.body),
    };
    if (fold) {
      yield* sql`UPDATE note_revisions SET ${sql.update(content)} WHERE id = ${last.id}`;
      return { kind: "folded", id: last.id };
    }
    const [inserted] = yield* sql<{ id: number }>`
      INSERT INTO note_revisions ${sql.insert({ ...content, note_id: note.id, author, client, caller })} RETURNING id`;
    return { kind: "created", id: inserted!.id };
  });

  /** Each note's whole history, oldest first, as its tags alone; a note without one has no entry. */
  const tagHistories = (noteIds: readonly string[]) =>
    run(
      Effect.gen(function* () {
        const found = new Map<string, TagRevision[]>();
        for (let at = 0; at < noteIds.length; at += IN_AT_ONCE) {
          const rows = yield* sql<{ note_id: string }>`
              SELECT note_id, id, tags, kind, author, updated_at FROM note_revisions
              WHERE note_id IN ${sql.in(noteIds.slice(at, at + IN_AT_ONCE))} ORDER BY id`;
          for (const row of rows) {
            const revision = yield* decodeTagRevision(row);
            const mine = found.get(row.note_id);
            if (mine) mine.push(revision);
            else found.set(row.note_id, [revision]);
          }
        }
        return found;
      }),
    );

  return {
    record,
    tagHistories,

    /** A note's whole history, oldest first: what its properties held. */
    tagHistory: (noteId: string) =>
      Effect.map(tagHistories([noteId]), (found) => found.get(noteId) ?? []),

    /** A note's history, newest first, without bodies. */
    revisions: (noteId: string, { limit = 50, offset = 0 } = {}) =>
      run(
        Effect.flatMap(
          sql`SELECT * FROM note_revisions WHERE note_id = ${noteId}
              ORDER BY id DESC LIMIT ${Math.min(limit, 500)} OFFSET ${offset}`,
          revisionRows,
        ),
      ),

    revision: (noteId: string, id: number) =>
      run(
        Effect.flatMap(
          sql`SELECT * FROM note_revisions WHERE note_id = ${noteId} AND id = ${id}`,
          (rows) => (rows[0] ? decodeRevision(rows[0]) : Effect.fail(new RevisionNotFound({ id }))),
        ),
      ),

    /** The revision just before `id`; none when `id` is the first. */
    previousRevision: (noteId: string, id: number) =>
      run(
        Effect.flatMap(
          sql`SELECT * FROM note_revisions WHERE note_id = ${noteId} AND id < ${id}
              ORDER BY id DESC LIMIT 1`,
          firstRevision,
        ),
      ),

    /** The latest revision, or the latest saved at or before `until` (an ISO timestamp). */
    latestRevision: (noteId: string, until?: string) =>
      run(
        Effect.flatMap(
          until === undefined
            ? sql`SELECT * FROM note_revisions WHERE note_id = ${noteId} ORDER BY id DESC LIMIT 1`
            : sql`SELECT * FROM note_revisions WHERE note_id = ${noteId} AND updated_at <= ${until}
                  ORDER BY id DESC LIMIT 1`,
          firstRevision,
        ),
      ),
  };
};
