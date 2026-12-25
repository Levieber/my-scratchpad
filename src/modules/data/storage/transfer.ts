// Moving everything out of the database and into another: the export archive's two ends
// (data/domain/archive.ts). Notes are written here, history included; views and pins go through their
// own areas.
import { createHash } from "node:crypto";

import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { ORIGIN_FILTERS, ORIGIN_PARTS, originOf } from "@/modules/access/domain/author";
import { WritingFrom } from "@/modules/access/storage/origin";
import type { ActivityDetail } from "@/modules/activity/domain/activity";
import type { ActivityLog, NewActivity } from "@/modules/activity/storage/activity";
import type {
  Archive,
  ArchiveActivity,
  ArchiveActivityDetail,
  ArchiveNote,
  ArchiveRevision,
  ExportedNote,
  ImportResult,
  ImportTally,
} from "@/modules/data/domain/archive";
import { filesIn } from "@/modules/files/domain/files";
import type { makeFiles } from "@/modules/files/storage/files";
import { inFences } from "@/modules/notes/domain/checklist";
import { rewriteLinks } from "@/modules/notes/domain/links";
import { kindOf, withStoredKind } from "@/modules/notes/domain/reference";
import { deriveTitle } from "@/modules/notes/domain/title";
import type { ListQuery } from "@/modules/notes/storage/note-search";
import type { makeNotes } from "@/modules/notes/storage/notes";
import type { makePins } from "@/modules/notes/storage/pins";
import { sameContent } from "@/modules/notes/storage/revisions";
import { decodeRevision } from "@/modules/notes/storage/rows";
import { normTags } from "@/modules/properties/domain/tags";
import type { makeViews } from "@/modules/views/storage/views";
import { diffStats } from "@/shared/diff/lines";
import { ruled } from "@/shared/domain/rules";
import type { NoteNotFound, PinLimit } from "@/shared/storage/errors";
import { freeId } from "@/shared/storage/free-id";
import { nowIso, run } from "@/shared/storage/sql";

// Notes are read a page at a time, as `list` caps a page.
const PAGE = 500;

export type ExportQuery = Omit<ListQuery, "limit" | "offset" | "trash">;

type Parts = {
  list: ReturnType<typeof makeNotes>["list"];
  checkParent: ReturnType<typeof makeNotes>["checkParent"];
  views: ReturnType<typeof makeViews>["views"];
  viewsWithTrash: ReturnType<typeof makeViews>["viewsWithTrash"];
  pinRows: ReturnType<typeof makePins>["pinRows"];
  importView: ReturnType<typeof makeViews>["importView"];
  importPin: ReturnType<typeof makePins>["importPin"];
  activity: ActivityLog;
  archivedFiles: ReturnType<typeof makeFiles>["archivedFiles"];
};

const isFiltered = (q: ExportQuery) =>
  Boolean(
    q.q?.trim() ||
    q.author ||
    ORIGIN_PARTS.some((part) => q[part] || q[ORIGIN_FILTERS[part]]?.length) ||
    q.tags?.length ||
    q.anyTags?.length ||
    q.notTags?.length ||
    q.notAuthors?.length ||
    q.under ||
    q.parent ||
    q.pages ||
    q.space,
  );

const tally = (): ImportTally => ({ created: 0, skipped: 0 });
const count = (part: ImportTally, outcome: "created" | "skipped") => {
  part[outcome]++;
};

const exportDetail = (
  detail: ActivityDetail | null,
  indexById: ReadonlyMap<number, number>,
): ArchiveActivityDetail | null => {
  if (!detail) return null;
  const revision_index =
    detail.revision_id !== undefined ? indexById.get(detail.revision_id) : undefined;
  const out: ArchiveActivityDetail = {
    ...(revision_index !== undefined && { revision_index }),
    ...(detail.previous_parent_id !== undefined && {
      previous_parent_id: detail.previous_parent_id,
    }),
    ...(detail.previous !== undefined && { previous: detail.previous }),
    ...(detail.via !== undefined && { via: detail.via }),
  };
  return Object.keys(out).length ? out : null;
};

const remappedId = (userId: string, original: string, attempt: number) =>
  createHash("sha256")
    .update(attempt === 0 ? `${userId}:${original}` : `${userId}:${original}:${attempt}`)
    .digest("base64url")
    .slice(0, 16);

const ID = "[A-Za-z0-9_-]{8,64}(?![A-Za-z0-9_-])";
/** A page named by its id in a search. */
const IN_SEARCH = new RegExp(`(\\bin:"?)(${ID})`, "g");
/** A page named by its id in a component's field, alone on its line. */
const IN_FIELD = new RegExp(`^(\\s*(?:into|from)\\s*[=:]\\s*["']?)(${ID})(?=["']?\\s*$)`);

/** What names notes by id, in every place one can be written, with the ids they are imported under. */
const renaming = (renamed: ReadonlyMap<string, string>) => {
  const swap = (_: string, before: string, id: string) => before + (renamed.get(id) ?? id);
  const query = (text: string) => (renamed.size ? text.replace(IN_SEARCH, swap) : text);
  // Tags are stored lowercase, so an id in one is compared that way.
  const byTag = new Map([...renamed].map(([from, to]) => [`into:${from.toLowerCase()}`, to]));
  return {
    query,
    body: (text: string) => {
      if (!renamed.size) return text;
      let next = text;
      if (text.includes("[["))
        for (const [oldId, nextId] of renamed) next = rewriteLinks(next, oldId, nextId);
      const lines = next.split("\n");
      const fenced = inFences(lines);
      return lines
        .map((line, i) => (fenced[i] ? query(line.replace(IN_FIELD, swap)) : line))
        .join("\n");
    },
    tags: (tags: readonly string[]) =>
      normTags(
        normTags(tags).map((tag) => {
          const id = byTag.get(tag);
          return id === undefined ? tag : `into:${id}`;
        }),
      ),
  };
};

export const makeTransfer = (sql: SqlClient.SqlClient, userId: string, parts: Parts) => {
  const mine = sql`owner_id = ${userId}`;

  const ownerOf = (id: string) =>
    Effect.map(
      sql<{ owner_id: string }>`SELECT owner_id FROM notes WHERE id = ${id}`,
      ([row]) => row?.owner_id,
    );

  /**
   * The id an archive's note is written with: its own, or one made from it while another account
   * holds that. A note already here under the made one keeps it once the other account's is gone,
   * or importing the same archive again would write a copy.
   */
  const chooseId = (original: string) =>
    Effect.gen(function* () {
      const holder = yield* ownerOf(original);
      if (holder === userId) return original;
      for (let attempt = 0; ; attempt++) {
        const candidate = remappedId(userId, original, attempt);
        const taken = yield* ownerOf(candidate);
        if (taken === userId) return candidate;
        if (!taken) return holder ? candidate : original;
      }
    });

  const revisionsOf = (ids: readonly string[]) =>
    Effect.gen(function* () {
      const byNote = new Map<string, ArchiveRevision[]>();
      const indexById = new Map<number, number>();
      if (!ids.length) return { byNote, indexById };
      const rows = yield* sql`
        SELECT r.* FROM note_revisions r JOIN notes n ON n.id = r.note_id
        WHERE n.owner_id = ${userId} AND r.note_id IN ${sql.in(ids)} ORDER BY r.id`;
      for (const row of yield* Effect.forEach(rows, decodeRevision)) {
        const { id, note_id, ...revision } = row;
        const list = byNote.get(note_id) ?? [];
        indexById.set(id, list.length);
        // Written for older readers, as the note's own kind is.
        byNote.set(note_id, [...list, { ...revision, kind: kindOf(revision.tags) }]);
      }
      return { byNote, indexById };
    });

  /**
   * Of each of `ids`, the page it is under as stored (a note reads a page in the trash as none,
   * and an archive with the trash must put it back under it) and when it went to the trash.
   */
  const storedOf = (ids: readonly string[]) =>
    Effect.map(
      ids.length
        ? sql<{ id: string; parent_id: string | null; deleted_at: string | null }>`
            SELECT id, parent_id, deleted_at FROM notes WHERE ${mine} AND id IN ${sql.in(ids)}`
        : Effect.succeed([]),
      (rows) => new Map(rows.map((r) => [r.id, r])),
    );

  /**
   * The notes `query` matches, all of them, with their history unless `history` is off, in one
   * read so the pages agree. Views are the user's own setup and go only in a whole export; pins go
   * with the notes they pin, and files with those that mention them. The trash is left out unless
   * `deleted`; with it, each note and view in it carries `deleted_at`, and every note its page as
   * stored.
   */
  const exportData = (
    query: ExportQuery,
    { history, deleted = false }: { history: boolean; deleted?: boolean },
  ) =>
    run(
      Effect.gen(function* () {
        const notes: ExportedNote[] = [];
        const revisionIndex = new Map<number, number>();
        for (let offset = 0; ; offset += PAGE) {
          const page = yield* parts.list({
            ...query,
            hideRecords: false,
            limit: PAGE,
            offset,
            trash: deleted,
          });
          const ids = page.map((n) => n.id);
          const revData = history ? yield* revisionsOf(ids) : undefined;
          if (revData) for (const [revId, idx] of revData.indexById) revisionIndex.set(revId, idx);
          const stored = deleted ? yield* storedOf(ids) : undefined;
          for (const { progress: _, subpages: __, space_id: ___, ...live } of page) {
            const row = stored?.get(live.id);
            const read = { ...live, kind: kindOf(live.tags) };
            const note: ExportedNote = row
              ? {
                  ...read,
                  parent_id: row.parent_id,
                  ...(row.deleted_at && { deleted_at: row.deleted_at }),
                }
              : read;
            notes.push(revData ? { ...note, revisions: revData.byNote.get(note.id) ?? [] } : note);
          }
          if (page.length < PAGE) break;
        }
        const whole = !isFiltered(query);
        const ids = new Set(notes.map((n) => n.id));
        const activity: ArchiveActivity[] | undefined =
          whole && history
            ? (yield* parts.activity.allActivity).map((entry): ArchiveActivity => ({
                created_at: entry.created_at,
                author: entry.author,
                ...originOf(entry),
                action: entry.action,
                target: entry.target,
                detail: exportDetail(entry.detail, revisionIndex),
                reviewed_at: entry.reviewed_at,
              }))
            : undefined;
        const mentioned = new Set(
          whole
            ? []
            : notes
                .flatMap((n) => [n, ...(n.revisions ?? [])])
                .flatMap(({ body }) => filesIn(body)),
        );
        return {
          // A parent is "by its id in the same archive": one this export left out would only
          // fail on import, so the note goes at the top.
          notes: notes.map((n) =>
            n.parent_id && !ids.has(n.parent_id) ? { ...n, parent_id: null } : n,
          ),
          views: whole ? yield* deleted ? parts.viewsWithTrash : parts.views : [],
          pins: (yield* parts.pinRows).filter((p) => ids.has(p.note_id)),
          files: (yield* parts.archivedFiles).filter((f) => whole || mentioned.has(f.id)),
          ...(activity !== undefined && { activity }),
        };
      }).pipe(sql.withTransaction),
    );

  /**
   * Writes one note as the archive had it: its dates, its author and its revisions as they are,
   * without the folding that live edits get. What it leaves out is filled in; a note that exists
   * under its `planned` id is left alone, and one that came without an id gets a free one. When the
   * archive carries no activity log, records `note.import` for the note.
   */
  const importNote = (
    note: ArchiveNote,
    planned: string | undefined,
    reserved: ReadonlySet<string>,
    named: ReturnType<typeof renaming>,
    importer: string,
    recordActivity: boolean,
  ) =>
    Effect.gen(function* () {
      const id = planned ?? (yield* freeId(sql, "notes", { reserved }));
      if (planned && (yield* sql`SELECT 1 FROM notes WHERE ${mine} AND id = ${id}`).length)
        return { id, created: false, revisionIds: [] as number[] };
      const now = yield* nowIso;
      const body = named.body(note.body ?? "");
      const row = {
        id,
        owner_id: userId,
        title: note.title?.trim() || deriveTitle(body),
        body,
        tags: withStoredKind(named.tags(note.tags ?? []), note.kind),
        author: note.author ?? importer,
        // A note that names its author says where from too, or that nobody recorded it; one that
        // names none is the importer's, written from where they import.
        ...(note.author === undefined ? yield* WritingFrom : originOf(note)),
        created_at: note.created_at ?? note.updated_at ?? now,
        updated_at: note.updated_at ?? note.created_at ?? now,
      };
      // A note the archive had in the trash goes back there, its 30 days counted from then.
      yield* sql`INSERT INTO notes ${sql.insert({
        ...row,
        tags: JSON.stringify(row.tags),
        kind: kindOf(row.tags),
        deleted_at: note.deleted_at ?? null,
      })}`;
      const history = (note.revisions ?? []).map((r) => ({
        ...r,
        body: named.body(r.body),
        tags: withStoredKind(named.tags(r.tags), r.kind),
      }));
      // A history ends at the note as it is, or the next edit would leave no trace of that. A file
      // may hold none, or one that stops before a change made to the note by hand.
      const latest = history.at(-1);
      if (!latest || !sameContent(latest, row))
        history.push({
          title: row.title,
          body: row.body,
          tags: row.tags,
          author: row.author,
          ...originOf(row),
          updated_at: row.updated_at,
        });
      let previous = "";
      const revisionIds: number[] = [];
      for (const revision of history) {
        const stats = diffStats(previous, revision.body);
        const [inserted] = yield* sql<{ id: number }>`INSERT INTO note_revisions ${sql.insert({
          note_id: id,
          title: revision.title,
          body: revision.body,
          tags: JSON.stringify(revision.tags),
          kind: kindOf(revision.tags),
          author: revision.author,
          ...originOf(revision),
          updated_at: revision.updated_at,
          added: revision.added ?? stats.added,
          removed: revision.removed ?? stats.removed,
        })} RETURNING id`;
        revisionIds.push(inserted!.id);
        previous = revision.body;
      }
      if (recordActivity)
        yield* parts.activity.append({
          created_at: now,
          author: importer,
          action: "note.import",
          target: id,
        });
      return { id, created: true, revisionIds };
    }).pipe(sql.withTransaction);

  /**
   * Imports what `parseArchive` read, as `importer`. Each note is its own transaction, so one
   * that fails costs only itself; pins apply only to notes this import created, since a note
   * that already existed is left exactly as it was.
   */
  const importArchive = (archive: Archive, importer: string) =>
    run(
      Effect.gen(function* () {
        const activityTally = tally();
        const result: ImportResult = {
          ...tally(),
          views: tally(),
          pins: tally(),
          activity: activityTally,
          failed: [...archive.rejected],
        };
        const imported = new Set<string>();
        const revisionIdsByNote = new Map<string, number[]>();
        const renamed = new Map<string, string>();
        const plannedIds: (string | undefined)[] = [];
        for (const note of archive.notes) {
          if (note.id === undefined) {
            plannedIds.push(undefined);
          } else {
            const targetId = yield* chooseId(note.id);
            if (targetId !== note.id) renamed.set(note.id, targetId);
            plannedIds.push(targetId);
          }
        }
        // An id made for one note is never the one a later note of the archive comes with.
        const reserved = new Set(plannedIds.filter((id) => id !== undefined));
        const idOf = (id: string) => renamed.get(id) ?? id;
        const named = renaming(renamed);
        const recordWrites = !archive.hasActivity;

        for (let i = 0; i < archive.notes.length; i++) {
          const note = archive.notes[i]!;
          const { id, created, revisionIds } = yield* importNote(
            note,
            plannedIds[i],
            reserved,
            named,
            importer,
            recordWrites,
          );
          if (created) {
            imported.add(id);
            revisionIdsByNote.set(id, revisionIds);
          }
          count(result, created ? "created" : "skipped");
        }
        // Parents once every note is in, since an archive may list a page after what is under it.
        // Only for the notes created now; one that already existed keeps its place.
        for (const note of archive.notes) {
          if (!note.id || !note.parent_id || !imported.has(idOf(note.id))) continue;
          const id = idOf(note.id);
          const parent = idOf(note.parent_id);
          yield* parts.checkParent(id, parent, { trash: true }).pipe(
            Effect.andThen(
              sql`UPDATE notes SET parent_id = ${parent} WHERE ${mine} AND id = ${id}`,
            ),
            Effect.catchTag("InvalidParent", (e) =>
              Effect.sync(
                () =>
                  void result.failed.push({
                    item: `parent of ${id}`,
                    ...e.said,
                    error: "invalidParent",
                    part: "parent",
                    id,
                  }),
              ),
            ),
          );
        }
        for (const view of archive.views) {
          const { outcome, id } = yield* parts.importView(
            { ...view, query: named.query(view.query) },
            recordWrites ? { author: importer } : {},
          );
          if (view.id !== undefined && id !== undefined && id !== view.id) renamed.set(view.id, id);
          count(result.views, outcome);
        }

        for (const archived of archive.pins) {
          const pin = { ...archived, note_id: idOf(archived.note_id) };
          const failed = (error: "noteNotFound" | "pinLimit") =>
            void result.failed.push({
              item: `pin ${pin.note_id}`,
              ...ruled(error === "pinLimit" ? "pinsFull" : "noteMissing"),
              error,
              part: "pin",
              id: pin.note_id,
            });
          if (!imported.has(pin.note_id)) {
            const known = yield* sql`SELECT 1 FROM notes WHERE ${mine} AND id = ${pin.note_id}`;
            if (known.length) count(result.pins, "skipped");
            else failed("noteNotFound");
            continue;
          }
          yield* parts
            .importPin(pin.note_id, pin.pinned_at, recordWrites ? { author: importer } : {})
            .pipe(
              Effect.match({
                onSuccess: (outcome) => count(result.pins, outcome),
                onFailure: (e: NoteNotFound | PinLimit) =>
                  failed(e._tag === "PinLimit" ? "pinLimit" : "noteNotFound"),
              }),
            );
        }

        const revisionsFor = (noteId: string) =>
          Effect.gen(function* () {
            const cached = revisionIdsByNote.get(noteId);
            if (cached) return cached;
            const rows = yield* sql<{ id: number }>`
              SELECT r.id FROM note_revisions r JOIN notes n ON n.id = r.note_id
              WHERE n.owner_id = ${userId} AND r.note_id = ${noteId} ORDER BY r.id`;
            const ids = rows.map((r) => r.id);
            revisionIdsByNote.set(noteId, ids);
            return ids;
          });

        const toImport: NewActivity[] = [];
        for (const entry of archive.activity) {
          let detail: ActivityDetail | null = null;
          if (entry.detail) {
            const revisionId =
              entry.detail.revision_index !== undefined
                ? (yield* revisionsFor(idOf(entry.target)))[entry.detail.revision_index]
                : undefined;
            const { previous_parent_id: page, via } = entry.detail;
            const mapped: ActivityDetail = {
              ...(revisionId !== undefined && { revision_id: revisionId }),
              ...(page !== undefined && { previous_parent_id: page === null ? null : idOf(page) }),
              ...(entry.detail.previous !== undefined && { previous: entry.detail.previous }),
              ...(via !== undefined && { via: idOf(via) }),
            };
            if (Object.keys(mapped).length) detail = mapped;
          }
          toImport.push({
            created_at: entry.created_at,
            author: entry.author,
            origin: originOf(entry),
            action: entry.action,
            target: idOf(entry.target),
            detail,
            reviewed_at: entry.reviewed_at ?? null,
          });
        }
        const restored = yield* parts.activity.importActivities(toImport);
        activityTally.created += restored.created;
        activityTally.skipped += restored.skipped;

        return result;
      }),
    );

  return { exportData, importArchive };
};
