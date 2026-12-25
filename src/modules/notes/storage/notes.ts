// Notes: create, read, change and delete. Their search is note-search.ts, their links note-links.ts.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import { WritingFrom } from "@/modules/access/storage/origin";
import type { ActivityLog } from "@/modules/activity/storage/activity";
import type { Steps } from "@/modules/docs/storage/steps";
import { noteProgress } from "@/modules/notes/domain/checklist";
import { kindOf } from "@/modules/notes/domain/reference";
import { applyEdits, type Edit } from "@/modules/notes/domain/replace";
import { deriveTitle } from "@/modules/notes/domain/title";
import { propertiesIn } from "@/modules/properties/domain/properties";
import { normTags } from "@/modules/properties/domain/tags";
import type { Note, NoteInput, Tag } from "@/shared/domain/domain";
import { ruled } from "@/shared/domain/rules";
import {
  EditRefused,
  InvalidParent,
  NoteChanged,
  NoteExists,
  NoteNotFound,
} from "@/shared/storage/errors";
import { freeId } from "@/shared/storage/free-id";
import { nowIso, run } from "@/shared/storage/sql";

import { makeNoteLinks } from "./note-links";
import { makeNoteSearch } from "./note-search";
import { type makeRevisions, sameContent } from "./revisions";
import { ALIVE, decodeNote, NOTE_COLUMNS } from "./rows";

const invalidParent = (rule: "parentSelf" | "parentMissing" | "parentLoop", ...params: string[]) =>
  new InvalidParent({ said: ruled(rule, ...params) });

export const makeNotes = (
  sql: SqlClient.SqlClient,
  userId: string,
  record: ReturnType<typeof makeRevisions>["record"],
  activity: ActivityLog,
  steps: Pick<Steps, "wrote">,
) => {
  const mine = sql`owner_id = ${userId}`;

  // A note in the trash is not found: only restoring it, or deleting it for good, reaches it.
  const findNote = (id: string) =>
    Effect.flatMap(
      sql`SELECT ${sql.literal(NOTE_COLUMNS)} FROM notes n
          WHERE n.owner_id = ${userId} AND n.id = ${id} AND ${sql.literal(ALIVE)}`,
      (rows) =>
        rows[0] ? Effect.map(decodeNote(rows[0]), Option.some) : Effect.succeed(Option.none()),
    );

  const getNote = (id: string) =>
    Effect.flatMap(findNote(id), (found) =>
      Option.isSome(found) ? Effect.succeed(found.value) : Effect.fail(new NoteNotFound({ id })),
    );

  const links = makeNoteLinks(sql, userId, { getNote, record, activity });

  /**
   * Fails with InvalidParent unless `parent` exists and is neither `id` nor a page under it,
   * which would make a loop no tree could show. A page in the trash doesn't exist, but for an
   * import (`trash`), which puts back what was under a page it also puts back in the trash.
   */
  const checkParent = (id: string, parent: string, { trash = false } = {}) =>
    Effect.gen(function* () {
      if (parent === id) yield* invalidParent("parentSelf");
      else {
        const alive = trash ? sql.literal("") : sql.literal("AND deleted_at IS NULL");
        if (!(yield* sql`SELECT 1 FROM notes WHERE ${mine} AND id = ${parent} ${alive}`).length)
          yield* invalidParent("parentMissing", parent);
        else {
          const above = yield* sql`
            WITH RECURSIVE up(id) AS (
              SELECT parent_id FROM notes WHERE ${mine} AND id = ${parent}
              UNION SELECT n.parent_id FROM notes n JOIN up ON n.id = up.id WHERE n.owner_id = ${userId}
            )
            SELECT 1 FROM up WHERE id = ${id} LIMIT 1`;
          if (above.length) yield* invalidParent("parentLoop");
        }
      }
    });

  const create = (input: NoteInput, author = "human") =>
    run(
      Effect.gen(function* () {
        const now = yield* nowIso;
        const body = input.body ?? "";
        const tags = normTags(input.tags);
        const note: Note = {
          id: input.id ?? (yield* freeId(sql, "notes")),
          title: input.title?.trim() || deriveTitle(body),
          body,
          tags,
          author,
          ...(yield* WritingFrom),
          created_at: now,
          updated_at: now,
          progress: noteProgress({ tags, body }),
          parent_id: input.parent_id ?? null,
          subpages: 0,
          space_id: null,
        };
        // A client retrying a create whose response it never got learns it already succeeded. An
        // id in the trash is taken too: restoring that note must not collide.
        if ((yield* sql`SELECT 1 FROM notes WHERE id = ${note.id}`).length)
          return yield* new NoteExists({ id: note.id });
        if (note.parent_id) yield* checkParent(note.id, note.parent_id);
        const { progress: _, subpages: __, space_id: ___, ...row } = note;
        yield* sql`INSERT INTO notes ${sql.insert({
          ...row,
          owner_id: userId,
          tags: JSON.stringify(note.tags),
          kind: kindOf(note.tags),
        })}`;
        const rev = yield* record(note, author);
        yield* activity.append({
          created_at: note.created_at,
          author,
          action: "note.create",
          target: note.id,
          detail: { revision_id: rev.id },
        });
        yield* steps.wrote(undefined, note, author);
        // Read back: its Space comes from the pages above it.
        return yield* getNote(note.id);
      }).pipe(sql.withTransaction),
    );

  const update = (
    id: string,
    patch: NoteInput,
    author = "human",
    /** Checked inside the write's transaction, so no other write can slip past it. */
    ifMatch: (current: Note) => boolean = () => true,
    /** `fold: false`: a revision of its own, however soon after its author's last. */
    { fold = true }: { fold?: boolean } = {},
  ) =>
    run(
      Effect.gen(function* () {
        const cur = yield* getNote(id);
        if (!ifMatch(cur)) return yield* new NoteChanged({ id });
        if (patch.parent_id) yield* checkParent(id, patch.parent_id);
        const body = patch.body ?? cur.body;
        const fields = {
          title: patch.title !== undefined ? patch.title.trim() || deriveTitle(body) : cur.title,
          body,
          tags: patch.tags !== undefined ? normTags(patch.tags) : cur.tags,
        };
        const parent_id = patch.parent_id !== undefined ? patch.parent_id : cur.parent_id;
        const contentChanged = !sameContent(cur, fields);
        // As stored: `cur` reads a note under a page in the trash as at the top, and moving it to
        // the top is still a move, or restoring that page would take it back.
        const [stored] = yield* sql<{ parent_id: string | null }>`
          SELECT parent_id FROM notes WHERE ${mine} AND id = ${id}`;
        const wasUnder = stored!.parent_id;
        const parentChanged = patch.parent_id !== undefined && parent_id !== wasUnder;
        // A no-op keeps the version, so it doesn't refuse another client's If-Match for nothing.
        if (!contentChanged && !parentChanged) return cur;
        const now = yield* Clock.currentTimeMillis;
        const next: Note = {
          ...cur,
          ...fields,
          // Always later than the last write, even within one millisecond: updated_at is the
          // version clients send back in If-Match, so two writes must never share one.
          updated_at: new Date(Math.max(now, Date.parse(cur.updated_at) + 1)).toISOString(),
          progress: noteProgress(fields),
          parent_id,
        };
        // The parent only when asked: under a page in the trash, `cur` reads none, and writing
        // that back would keep the note from going back under the page when it is restored.
        yield* sql`UPDATE notes SET ${sql.update({
          title: next.title,
          body: next.body,
          tags: JSON.stringify(next.tags),
          kind: kindOf(next.tags),
          ...(patch.parent_id !== undefined && { parent_id: next.parent_id }),
          updated_at: next.updated_at,
        })} WHERE ${mine} AND id = ${id}`;
        const previousParent = parentChanged ? wasUnder : undefined;
        if (contentChanged) {
          const rev = yield* record(next, author, { fold });
          if (rev.kind === "created")
            yield* activity.append({
              created_at: next.updated_at,
              author,
              action: "note.edit",
              target: id,
              detail: {
                revision_id: rev.id,
                ...(previousParent !== undefined && { previous_parent_id: previousParent }),
              },
            });
          else yield* activity.foldRevision(id, rev.id, next.updated_at, author, previousParent);
        } else {
          yield* activity.append({
            created_at: next.updated_at,
            author,
            action: "note.edit",
            target: id,
            detail: { previous_parent_id: wasUnder },
          });
        }
        yield* steps.wrote(cur, next, author);
        // Read back: a new page or a `space` tag changes its Space.
        return yield* getNote(id);
      }).pipe(sql.withTransaction),
    );

  // One transaction around the read and the write: another request's write can't land between them.
  const append = (
    id: string,
    text: string,
    author = "human",
    ifMatch: (current: Note) => boolean = () => true,
  ) =>
    run(
      Effect.gen(function* () {
        const cur = yield* getNote(id);
        const sep = text && cur.body && !cur.body.endsWith("\n") ? "\n" : "";
        return yield* update(id, { body: cur.body + sep + text }, author, ifMatch);
      }).pipe(sql.withTransaction),
    );

  /**
   * `edits` applied to the note's body, all or none, as one write (one revision, none if the body
   * comes out the same). Read, checked and written in one transaction, like append.
   */
  const replace = (
    id: string,
    edits: readonly Edit[],
    author = "human",
    ifMatch: (current: Note) => boolean = () => true,
  ) =>
    run(
      Effect.gen(function* () {
        const cur = yield* getNote(id);
        if (!ifMatch(cur)) return yield* new NoteChanged({ id });
        const out = applyEdits(cur.body, edits);
        if (!out.ok) {
          const { ok: _, ...refused } = out;
          return yield* new EditRefused(refused);
        }
        return yield* update(id, { body: out.body }, author);
      }).pipe(sql.withTransaction),
    );

  return {
    ...makeNoteSearch(sql, userId, links.resolveLinks),
    ...links,
    checkParent,
    get: (id: string) => run(getNote(id)),
    create,
    update,
    append,
    replace,

    /**
     * Moves the note to the trash, history, pin and place kept. Its link is revoked, as before:
     * restoring a note never makes it public again behind the person's back.
     */
    delete: (id: string, author = "human", ifMatch: (current: Note) => boolean = () => true) =>
      run(
        Effect.gen(function* () {
          const cur = yield* getNote(id);
          if (!ifMatch(cur)) yield* new NoteChanged({ id });
          else {
            const now = yield* nowIso;
            yield* sql`UPDATE notes SET deleted_at = ${now} WHERE ${mine} AND id = ${id} AND deleted_at IS NULL`;
            yield* sql`DELETE FROM shares WHERE note_id = ${id}`;
            yield* activity.append({ created_at: now, author, action: "note.delete", target: id });
          }
        }).pipe(sql.withTransaction),
      ),

    /** Takes the note out of the trash, as it was. Fails unless it is in the trash. */
    restore: (id: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const rows = yield* sql`UPDATE notes SET deleted_at = NULL
                                  WHERE ${mine} AND id = ${id} AND deleted_at IS NOT NULL RETURNING id`;
          if (!rows.length) return yield* new NoteNotFound({ id });
          yield* activity.append({
            created_at: yield* nowIso,
            author,
            action: "note.restore",
            target: id,
          });
          return yield* getNote(id);
        }).pipe(sql.withTransaction),
      ),

    /**
     * Deletes a note in the trash for good, with its history. Only from the trash: nothing else
     * deletes a note. What was under it stays, at the top.
     */
    purge: (id: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const rows =
            yield* sql`DELETE FROM notes WHERE ${mine} AND id = ${id} AND deleted_at IS NOT NULL RETURNING id`;
          if (!rows.length) yield* new NoteNotFound({ id });
          else
            yield* activity.append({
              created_at: yield* nowIso,
              author,
              action: "note.purge",
              target: id,
            });
        }).pipe(sql.withTransaction),
      ),

    tags: run(
      sql<Tag>`SELECT value AS tag, COUNT(*) AS count FROM notes, json_each(notes.tags)
               WHERE notes.owner_id = ${userId} AND notes.deleted_at IS NULL
               GROUP BY value ORDER BY count DESC, tag`,
    ).pipe(Effect.map((rows) => [...rows])),

    /** The properties the live notes' tags name, read by properties/domain/properties.ts. */
    /** Only the prefixed tags are read, in SQL; grouped per note here for properties/domain/properties.ts. */
    properties: run(
      sql<{ id: string; tag: string }>`SELECT n.id AS id, t.value AS tag
               FROM notes n, json_each(n.tags) t
               WHERE n.owner_id = ${userId} AND n.deleted_at IS NULL AND instr(t.value, ':') > 0`,
    ).pipe(
      Effect.map((rows) => {
        const byNote = new Map<string, string[]>();
        for (const r of rows) byNote.set(r.id, [...(byNote.get(r.id) ?? []), r.tag]);
        return propertiesIn([...byNote.values()].map((tags) => ({ tags })));
      }),
    ),
  };
};
