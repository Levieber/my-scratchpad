// The `[[links]]` between notes: who links to a note, what a target names, and renaming them.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";
import type * as SqlError from "effect/sql/SqlError";

import type { ActivityLog } from "@/modules/activity/storage/activity";
import { noteProgress } from "@/modules/notes/domain/checklist";
import {
  isValidLinkTarget,
  noteLinks,
  rewriteLinks,
  sameTitle,
  targetsIn,
  titleKey,
} from "@/modules/notes/domain/links";
import { MAX_GROWN_LENGTH } from "@/modules/notes/domain/note-size";
import type { LinkedNote, Note, ResolvedLink } from "@/shared/domain/domain";
import { NoteChanged, type NoteNotFound, NoteTooLarge } from "@/shared/storage/errors";
import { run } from "@/shared/storage/sql";

import type { makeRevisions } from "./revisions";
import { ALIVE, decodeNote, NOTE_COLUMNS } from "./rows";

export const makeNoteLinks = (
  sql: SqlClient.SqlClient,
  userId: string,
  {
    getNote,
    record,
    activity,
  }: {
    getNote: (id: string) => Effect.Effect<Note, NoteNotFound | SqlError.SqlError>;
    record: ReturnType<typeof makeRevisions>["record"];
    activity: ActivityLog;
  },
) => {
  const mine = sql`owner_id = ${userId}`;

  /**
   * The notes linking to `id`, latest first: by its id, or by its title when no note updated
   * later shares it (a title names the latest note with it). Read with the same parser as the
   * PWA's links, from the bodies that hold a link at all, so the two never disagree.
   */
  const backlinks = (id: string) =>
    run(
      Effect.gen(function* () {
        const note = yield* getNote(id);
        // Titles are compared as the PWA does (sameTitle), not by SQLite's NOCASE, which folds
        // ASCII only: "Ção" and "ção" are one title to a link.
        const titles = yield* sql<{ id: string; title: string }>`
          SELECT id, title FROM notes WHERE ${mine} AND deleted_at IS NULL ORDER BY updated_at DESC, rowid DESC`;
        const byTitle = titles.find((t) => sameTitle(t.title, note.title))?.id === id;
        const rows = yield* sql`
          SELECT ${sql.literal(NOTE_COLUMNS)} FROM notes n
          WHERE n.owner_id = ${userId} AND n.id != ${id} AND instr(n.body, '[[') > 0 AND ${sql.literal(ALIVE)}
          ORDER BY n.updated_at DESC, n.rowid DESC`;
        const linking = yield* Effect.forEach(rows, decodeNote);
        return linking.filter((n) =>
          noteLinks(n.body).some(
            ({ target }) => target === id || (byTitle && sameTitle(target, note.title)),
          ),
        );
      }),
    );

  /**
   * The note each `[[target]]` names: an id first, else the latest note with that title, as
   * backlinks and the PWA read a link. Targets that name no note are left out.
   */
  const notesNamed = (targets: readonly string[]) =>
    run(
      Effect.gen(function* () {
        const found = new Map<string, LinkedNote>();
        if (!targets.length) return found;
        const notes = yield* sql<LinkedNote>`
          SELECT id, title FROM notes WHERE ${mine} AND deleted_at IS NULL ORDER BY updated_at DESC, rowid DESC`;
        const byId = new Map(notes.map((n) => [n.id, n]));
        // Latest first, so the first note with a title is the one it names.
        const byTitle = new Map<string, LinkedNote>();
        for (const n of notes)
          if (!byTitle.has(titleKey(n.title))) byTitle.set(titleKey(n.title), n);
        for (const target of targets) {
          const named = byId.get(target) ?? byTitle.get(titleKey(target));
          if (named) found.set(target, named);
        }
        return found;
      }),
    );

  /**
   * The live note whose id `name` is, and those that could be named by it as a title. An id in a tag
   * (`into:`) has lost its capitals, so one that differs only in those is the note's too.
   */
  const pagesNamed = (name: string) =>
    run(
      Effect.map(
        sql<{
          id: string;
          title: string;
        }>`SELECT id, title FROM notes WHERE ${mine} AND deleted_at IS NULL`,
        (notes) => ({
          byId:
            notes.find((n) => n.id === name) ??
            notes.find((n) => n.id.toLowerCase() === name.toLowerCase()) ??
            null,
          byTitle: notes.filter((n) => sameTitle(n.title, name)),
        }),
      ),
    );

  /** The id of the note each `[[target]]` names (notesNamed). */
  const resolveLinks = (targets: readonly string[]) =>
    Effect.map(notesNamed(targets), (named) => new Map([...named].map(([t, n]) => [t, n.id])));

  /** The links in a note's body, in order, each with the note it names or null (notesNamed). */
  const links = (id: string) =>
    Effect.gen(function* () {
      const { body } = yield* run(getNote(id));
      const named = yield* notesNamed(targetsIn(body));
      const found = noteLinks(body);
      return found.map((l): ResolvedLink => ({ ...l, note: named.get(l.target) ?? null }));
    });

  /**
   * Live notes whose `[[from]]` / `[[from|text]]` links would be rewritten to `id`'s current title.
   * Empty if any live note still matches `from` by id or title, so a shared title is never redirected.
   */
  const linkRenameCandidates = (id: string, from: string) =>
    Effect.gen(function* () {
      const target = yield* getNote(id);
      const needle = from.trim();
      if (!needle || !isValidLinkTarget(target.title) || sameTitle(needle, target.title))
        return { target, matches: [] as { note: Note; nextBody: string }[] };
      const titles = yield* sql<{ id: string; title: string }>`
        SELECT id, title FROM notes WHERE ${mine} AND deleted_at IS NULL`;
      if (titles.some((t) => t.id === needle || sameTitle(t.title, needle)))
        return { target, matches: [] as { note: Note; nextBody: string }[] };
      const rows = yield* sql`
        SELECT ${sql.literal(NOTE_COLUMNS)} FROM notes n
        WHERE n.owner_id = ${userId} AND n.id != ${id} AND instr(n.body, '[[') > 0 AND ${sql.literal(ALIVE)}
        ORDER BY n.updated_at DESC, n.rowid DESC`;
      const linking = yield* Effect.forEach(rows, decodeNote);
      const matches: { note: Note; nextBody: string }[] = [];
      for (const note of linking) {
        if ((note.body.split("[[").length - 1) * target.title.length > MAX_GROWN_LENGTH)
          return yield* new NoteTooLarge();
        const nextBody = rewriteLinks(note.body, needle, target.title);
        if (nextBody !== note.body) matches.push({ note, nextBody });
      }
      return { target, matches };
    });

  /** The notes `renameLinks(id, from)` would change, without writing anything. */
  const previewRenameLinks = (id: string, from: string) =>
    run(Effect.map(linkRenameCandidates(id, from), ({ matches }) => matches.map((m) => m.note)));

  /**
   * Rewrites every live note's `[[from]]` and `[[from|text]]` to `id`'s current title when no live
   * note still has `from`, recording a distinct revision per changed note by `author`.
   */
  const renameLinks = (
    id: string,
    from: string,
    author = "human",
    ifMatch: (current: Note) => boolean = () => true,
  ) =>
    run(
      Effect.gen(function* () {
        const { target, matches } = yield* linkRenameCandidates(id, from);
        if (!ifMatch(target)) return yield* new NoteChanged({ id });
        const changed: Note[] = [];
        for (const { note, nextBody } of matches) {
          const now = yield* Clock.currentTimeMillis;
          const next: Note = {
            ...note,
            body: nextBody,
            updated_at: new Date(Math.max(now, Date.parse(note.updated_at) + 1)).toISOString(),
            progress: noteProgress({ tags: note.tags, body: nextBody }),
          };
          yield* sql`UPDATE notes SET ${sql.update({
            body: next.body,
            updated_at: next.updated_at,
          })} WHERE ${mine} AND id = ${note.id}`;
          // Always a distinct revision, never folded into an earlier edit: every rewrite shows in
          // history and can be restored independently.
          const rev = yield* record(next, author, { fold: false });
          yield* activity.append({
            created_at: next.updated_at,
            author,
            action: "note.edit",
            target: note.id,
            detail: { revision_id: rev.id },
          });
          changed.push(next);
        }
        return changed;
      }).pipe(sql.withTransaction),
    );

  return {
    backlinks,
    links,
    previewRenameLinks,
    renameLinks,
    resolveLinks,
    notesNamed,
    pagesNamed,
  };
};
