// Moving everything out of the database and into another: the export archive's two ends
// (shared/archive.ts). Notes are written here, history included; views and pins go through their
// own areas.
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import type { ActivityDetail } from "@/shared/activity";
import type {
  Archive,
  ArchiveActivity,
  ArchiveActivityDetail,
  ArchiveNote,
  ArchiveRevision,
  ExportedNote,
  ImportResult,
  ImportTally,
} from "@/shared/archive";
import { originOf } from "@/shared/author";
import { diffStats } from "@/shared/diff/lines";
import { newId } from "@/shared/ids";
import { kindOf, withStoredKind } from "@/shared/reference";
import { ruled } from "@/shared/rules";
import { normTags } from "@/shared/tags";
import { deriveTitle } from "@/shared/title";

import type { ActivityLog, NewActivity } from "./activity";
import type { NoteNotFound, PinLimit } from "./errors";
import { type ListQuery, makeNotes } from "./notes";
import { WritingFrom } from "./origin";
import type { makePins } from "./pins";
import { decodeRevision } from "./rows";
import { nowIso, run } from "./sql";
import type { makeViews } from "./views";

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
};

const isFiltered = (q: ExportQuery) =>
  Boolean(
    q.q?.trim() ||
    q.author ||
    q.client ||
    q.caller ||
    q.tags?.length ||
    q.anyTags?.length ||
    q.notTags?.length ||
    q.notAuthors?.length ||
    q.notClients?.length ||
    q.notCallers?.length ||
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

export const makeTransfer = (sql: SqlClient.SqlClient, parts: Parts) => {
  const revisionsOf = (ids: readonly string[]) =>
    Effect.gen(function* () {
      const byNote = new Map<string, ArchiveRevision[]>();
      const indexById = new Map<number, number>();
      if (!ids.length) return { byNote, indexById };
      const rows =
        yield* sql`SELECT * FROM note_revisions WHERE note_id IN ${sql.in(ids)} ORDER BY id`;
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
            SELECT id, parent_id, deleted_at FROM notes WHERE id IN ${sql.in(ids)}`
        : Effect.succeed([]),
      (rows) => new Map(rows.map((r) => [r.id, r])),
    );

  /**
   * The notes `query` matches, all of them, with their history unless `history` is off, in one
   * read so the pages agree. Views are the user's own setup and go only in a whole export; pins go
   * with the notes they pin. The trash is left out unless `deleted`; with it, each note and view
   * in it carries `deleted_at`, and every note its page as stored.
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
                client: entry.client,
                caller: entry.caller,
                action: entry.action,
                target: entry.target,
                detail: exportDetail(entry.detail, revisionIndex),
                reviewed_at: entry.reviewed_at,
              }))
            : undefined;
        return {
          // A parent is "by its id in the same archive": one this export left out would only
          // fail on import, so the note goes at the top.
          notes: notes.map((n) =>
            n.parent_id && !ids.has(n.parent_id) ? { ...n, parent_id: null } : n,
          ),
          views: whole ? yield* deleted ? parts.viewsWithTrash : parts.views : [],
          pins: (yield* parts.pinRows).filter((p) => ids.has(p.note_id)),
          ...(activity !== undefined && { activity }),
        };
      }).pipe(sql.withTransaction),
    );

  /**
   * Writes one note as the archive had it: its dates, its author and its revisions as they are,
   * without the folding that live edits get. What it leaves out is filled in; a note that exists
   * is left alone. When the archive carries no activity log, records `note.import` for the note.
   */
  const importNote = (note: ArchiveNote, importer: string, recordActivity: boolean) =>
    Effect.gen(function* () {
      const id = note.id ?? newId();
      if ((yield* sql`SELECT 1 FROM notes WHERE id = ${id}`).length)
        return { id, created: false, revisionIds: [] as number[] };
      const now = yield* nowIso;
      const body = note.body ?? "";
      const row = {
        id,
        title: note.title?.trim() || deriveTitle(body),
        body,
        tags: withStoredKind(normTags(note.tags), note.kind),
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
      const history: readonly ArchiveRevision[] = note.revisions?.length
        ? note.revisions
        : [
            {
              title: row.title,
              body: row.body,
              tags: row.tags,
              author: row.author,
              client: row.client,
              caller: row.caller,
              updated_at: row.updated_at,
            },
          ];
      let previous = "";
      const revisionIds: number[] = [];
      for (const revision of history) {
        const stats = diffStats(previous, revision.body);
        const tags = withStoredKind(normTags(revision.tags), revision.kind);
        const [inserted] = yield* sql<{ id: number }>`INSERT INTO note_revisions ${sql.insert({
          note_id: id,
          title: revision.title,
          body: revision.body,
          tags: JSON.stringify(tags),
          kind: kindOf(tags),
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
        const recordWrites = !archive.hasActivity;

        for (const note of archive.notes) {
          const { id, created, revisionIds } = yield* importNote(note, importer, recordWrites);
          if (created) {
            imported.add(id);
            revisionIdsByNote.set(id, revisionIds);
          }
          count(result, created ? "created" : "skipped");
        }
        // Parents once every note is in, since an archive may list a page after what is under it.
        // Only for the notes created now; one that already existed keeps its place.
        for (const note of archive.notes) {
          const id = note.id;
          if (!id || !note.parent_id || !imported.has(id)) continue;
          yield* parts.checkParent(id, note.parent_id, { trash: true }).pipe(
            Effect.andThen(sql`UPDATE notes SET parent_id = ${note.parent_id} WHERE id = ${id}`),
            Effect.catchTag("InvalidParent", (e) =>
              Effect.sync(
                () =>
                  void result.failed.push({
                    item: `parent of ${id}`,
                    message: e.reason,
                    ...(e.rule && { rule: e.rule }),
                    ...(e.params && { params: [...e.params] }),
                    error: "invalidParent",
                    part: "parent",
                    id,
                  }),
              ),
            ),
          );
        }
        for (const view of archive.views)
          count(
            result.views,
            yield* parts.importView(view, recordWrites ? { author: importer } : {}),
          );

        for (const pin of archive.pins) {
          const failed = (error: "noteNotFound" | "pinLimit") =>
            void result.failed.push({
              item: `pin ${pin.note_id}`,
              ...ruled(error === "pinLimit" ? "pinsFull" : "noteMissing"),
              error,
              part: "pin",
              id: pin.note_id,
            });
          if (!imported.has(pin.note_id)) {
            const known = yield* sql`SELECT 1 FROM notes WHERE id = ${pin.note_id}`;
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
              SELECT id FROM note_revisions WHERE note_id = ${noteId} ORDER BY id`;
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
                ? (yield* revisionsFor(entry.target))[entry.detail.revision_index]
                : undefined;
            const mapped: ActivityDetail = {
              ...(revisionId !== undefined && { revision_id: revisionId }),
              ...(entry.detail.previous_parent_id !== undefined && {
                previous_parent_id: entry.detail.previous_parent_id,
              }),
              ...(entry.detail.previous !== undefined && { previous: entry.detail.previous }),
              ...(entry.detail.via !== undefined && { via: entry.detail.via }),
            };
            if (Object.keys(mapped).length) detail = mapped;
          }
          toImport.push({
            created_at: entry.created_at,
            author: entry.author,
            ...originOf(entry),
            action: entry.action,
            target: entry.target,
            detail,
            reviewed_at: entry.reviewed_at ?? null,
          });
        }
        if (toImport.length) {
          const restored = yield* parts.activity.importActivities(toImport);
          activityTally.created += restored.created;
          activityTally.skipped += restored.skipped;
        }

        return result;
      }),
    );

  return { exportData, importArchive };
};
