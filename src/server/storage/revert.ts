// Undoing what the activity log recorded: each entry by its inverse, through the writes a person
// makes, never over what someone changed since.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import type {
  ActivityAction,
  ActivityEntry,
  RevertConflict,
  RevertReason,
  ViewSnapshot,
} from "@/shared/activity";
import { REVERT_REASONS } from "@/shared/activity";
import type { NoteInput } from "@/shared/domain";
import { revisionContent } from "@/shared/revisions";

import type { ActivityLog } from "./activity";
import type { makeNotes } from "./notes";
import type { makePins } from "./pins";
import { type makeRevisions, sameContent } from "./revisions";
import { decodeRevision } from "./rows";
import type { makeShares } from "./shares";
import { run } from "./sql";
import type { makeViews } from "./views";

type Parts = {
  activity: ActivityLog;
  notes: ReturnType<typeof makeNotes>;
  history: Omit<ReturnType<typeof makeRevisions>, "record">;
  views: ReturnType<typeof makeViews>;
  pins: ReturnType<typeof makePins>;
  shares: ReturnType<typeof makeShares>;
};

/** A change that stays as it is, and why. */
type Conflict = Pick<RevertConflict, "entry" | "reason" | "changed">;

class LeftAlone extends Schema.TaggedError<LeftAlone>()("LeftAlone", {
  reason: Schema.Literals(Object.keys(REVERT_REASONS) as RevertReason[]),
  changed: Schema.NullOr(Schema.Struct({ author: Schema.String, at: Schema.String })),
}) {}

const leave = (reason: RevertReason) => new LeftAlone({ reason, changed: null });

/** Left as it is because of a later change, whose overwriting nobody asked for. */
const changedBy = (author: string, at: string) =>
  new LeftAlone({ reason: "changedSince", changed: { author, at } });

const sameSettings = (a: ViewSnapshot, b: ViewSnapshot | null) =>
  b !== null &&
  a.name === b.name &&
  a.query === b.query &&
  a.layout === b.layout &&
  JSON.stringify(a.options) === JSON.stringify(b.options);

/** The actions that each undo another of theirs: in the trash or not, shared or not, pinned or not. */
const OPPOSITES: readonly (readonly ActivityAction[])[] = [
  ["note.create", "note.import", "note.delete", "note.restore"],
  ["note.share", "note.unshare"],
  ["note.pin", "note.unpin"],
  ["view.create", "view.delete", "view.restore"],
];

/**
 * Whether `entries`, undone together, hold an older one that decides what `entry` would be undone
 * to: a note's deletion says nothing once its creation is undone too. Without this, undoing the
 * two again would take the revert that did for a later change by the person.
 */
const decidedBefore = (entry: ActivityEntry, entries: readonly ActivityEntry[]) => {
  const opposites = OPPOSITES.find((actions) => actions.includes(entry.action));
  return entries.some(
    (e) => e.target === entry.target && e.id < entry.id && opposites?.includes(e.action),
  );
};

// Undoing is the person's doing, whoever sent the request for it.
const BY = "human";

type Written = { deleted_at: string | null };

/** The row of what `entry` changed, which must be there and out of the trash. */
const live = <R extends Written>(row: R | undefined) =>
  Effect.gen(function* () {
    if (!row) return yield* leave("deletedForGood");
    if (row.deleted_at !== null) return yield* leave("inTrash");
    return row;
  });

export const makeRevert = (
  sql: SqlClient.SqlClient,
  { activity, notes, history, views, pins, shares }: Parts,
) => {
  const noteRow = (id: string) =>
    Effect.map(
      sql<Written & { parent_id: string | null }>`
        SELECT parent_id, deleted_at FROM notes WHERE id = ${id}`,
      ([row]) => row,
    );
  const viewRow = (id: string) =>
    Effect.map(sql<Written>`SELECT deleted_at FROM views WHERE id = ${id}`, ([row]) => row);
  const isThere = (table: "shares" | "pins", id: string) =>
    Effect.map(sql`SELECT 1 FROM ${sql(table)} WHERE note_id = ${id}`, (rows) => rows.length > 0);

  /**
   * The latest of `actions` on what `entry` changed, after it and, at the latest, entry `until`:
   * the last one logged before this revert, whose own writes are not someone's later change.
   */
  const latestSince = (
    entry: ActivityEntry,
    until: number,
    actions: readonly ActivityAction[],
    author?: string,
  ) =>
    Effect.map(
      sql<{ author: string; created_at: string }>`
        SELECT author, created_at FROM activity
        WHERE target = ${entry.target} AND id > ${entry.id} AND id <= ${until}
          AND action IN ${sql.in(actions)}
          AND ${author === undefined ? sql.literal("1") : sql`author = ${author}`}
        ORDER BY id DESC LIMIT 1`,
      ([row]) => row,
    );

  /** Fails when the person is who last chose what `entry` chose: in the trash or not, say. */
  const unlessChosenSince = (
    entry: ActivityEntry,
    until: number,
    actions: readonly ActivityAction[],
  ) =>
    Effect.gen(function* () {
      const last = yield* latestSince(entry, until, actions);
      if (last?.author === BY) yield* changedBy(last.author, last.created_at);
    });

  /**
   * Fails when the person has since written in a note that undoing `entry` would move to the
   * trash: a revision of theirs that only they wrote. Putting an older version back (a revert
   * does) writes nothing new.
   */
  const unlessWrittenSince = (entry: ActivityEntry) =>
    Effect.gen(function* () {
      const rows =
        yield* sql`SELECT * FROM note_revisions WHERE note_id = ${entry.target} ORDER BY id`;
      const revisions = yield* Effect.forEach(rows, decodeRevision);
      const own = entry.detail?.revision_id;
      const base = revisions.findLastIndex((r) =>
        own === undefined ? r.updated_at <= entry.created_at : r.id <= own,
      );
      const theirs = revisions.find(
        (r, i) =>
          i > base && r.author === BY && !revisions.slice(0, i).some((old) => sameContent(old, r)),
      );
      if (theirs) yield* changedBy(theirs.author, theirs.updated_at);
    });

  /** Fails when the person has since moved the note elsewhere than where `entry` left it. */
  const unlessMovedSince = (entry: ActivityEntry, until: number, parent: string | null) =>
    Effect.gen(function* () {
      const moves = yield* sql<{ author: string; created_at: string }>`
        SELECT author, created_at FROM activity
        WHERE target = ${entry.target} AND id > ${entry.id} AND id <= ${until}
          AND author = ${BY} AND json_type(detail, '$.previous_parent_id') IS NOT NULL
        ORDER BY id DESC LIMIT 1`;
      if (moves[0] && parent !== (yield* activity.parentAfter(entry)))
        yield* changedBy(moves[0].author, moves[0].created_at);
    });

  /**
   * Fails when the person shares the note by a link of theirs, or added a note to what its link
   * brought in: revoking it, as the trash does too, would revoke those for good.
   */
  const unlessSharedSince = (entry: ActivityEntry, until: number) =>
    Effect.gen(function* () {
      const id = entry.target;
      if (!(yield* isThere("shares", id))) return;
      yield* unlessChosenSince(entry, until, SHARING);
      const brought = yield* sql<{ author: string; created_at: string }>`
        SELECT a.author, a.created_at FROM shares s JOIN activity a ON a.target = s.note_id
        WHERE s.via = ${id} AND a.action = 'note.share' AND a.author = ${BY}
          AND a.created_at = s.created_at LIMIT 1`;
      if (brought[0]) yield* changedBy(brought[0].author, brought[0].created_at);
    });

  const unlessSetSince = (entry: ActivityEntry, until: number) =>
    Effect.gen(function* () {
      const theirs = yield* latestSince(entry, until, ["view.update"], BY);
      const now = yield* activity.viewNow(entry.target);
      if (theirs && now && !sameSettings(now, yield* activity.viewAfter(entry)))
        yield* changedBy(theirs.author, theirs.created_at);
    });

  const TRASHING = ["note.delete", "note.restore"] as const;
  const SHARING = ["note.share", "note.unshare"] as const;
  const PINNING = ["note.pin", "note.unpin"] as const;
  const VIEW_TRASHING = ["view.delete", "view.restore"] as const;

  /** What an edit changed, put back: its content, the page it moved from, or both. */
  const undoEdit = (entry: ActivityEntry) =>
    Effect.gen(function* () {
      const id = entry.target;
      const row = yield* live(yield* noteRow(id));
      const { revision_id, previous_parent_id } = entry.detail ?? {};
      if (revision_id === undefined && previous_parent_id === undefined)
        return yield* leave("noEarlierVersion");
      let patch: NoteInput = {};
      if (revision_id !== undefined) {
        const written = yield* history.revision(id, revision_id);
        const before = yield* history.previousRevision(id, revision_id);
        if (Option.isNone(before)) return yield* leave("noEarlierVersion");
        const now = yield* notes.get(id);
        if (sameContent(now, written)) patch = revisionContent(before.value);
        else if (!sameContent(now, before.value)) {
          const latest = Option.getOrElse(yield* history.latestRevision(id), () => written);
          return yield* changedBy(latest.author, latest.updated_at);
        }
      }
      if (previous_parent_id !== undefined && row.parent_id !== previous_parent_id) {
        if (row.parent_id !== (yield* activity.parentAfter(entry))) {
          const [move] = yield* sql<{ author: string; created_at: string }>`
            SELECT author, created_at FROM activity
            WHERE target = ${id} AND json_type(detail, '$.previous_parent_id') IS NOT NULL
            ORDER BY id DESC LIMIT 1`;
          return yield* changedBy(move!.author, move!.created_at);
        }
        patch = { ...patch, parent_id: previous_parent_id };
      }
      if (Object.keys(patch).length)
        yield* notes.update(id, patch, BY, () => true, { fold: false });
      // Under a page in the trash it reads as at the top already, so the update left the page
      // stored, and restoring that page would take the note back under it.
      if (patch.parent_id === null) yield* sql`UPDATE notes SET parent_id = NULL WHERE id = ${id}`;
      return undefined;
    });

  const undoShare = (entry: ActivityEntry, until: number) =>
    Effect.gen(function* () {
      const id = entry.target;
      if (!(yield* isThere("shares", id))) return;
      yield* unlessSharedSince(entry, until);
      yield* shares.unshare(id, BY);
    });

  /**
   * A note shared by another's link is shared by that link again, or not at all: on a link of its
   * own it would stay public once the other is revoked.
   */
  const shareAgain = ({ target, detail }: ActivityEntry) =>
    Effect.gen(function* () {
      const via = detail?.via;
      if (via === undefined) yield* shares.share(target, [], BY);
      else if (yield* isThere("shares", via)) yield* shares.share(via, [target], BY);
      else yield* leave("linkGone");
    });

  const undoViewUpdate = (entry: ActivityEntry, until: number) =>
    Effect.gen(function* () {
      yield* live(yield* viewRow(entry.target));
      const previous = entry.detail?.previous;
      if (!previous) return yield* leave("noEarlierVersion");
      const now = yield* activity.viewNow(entry.target);
      if (sameSettings(previous, now)) return undefined;
      const after = yield* activity.viewAfter(entry);
      if (!after || !sameSettings(after, now)) {
        const last = yield* latestSince(entry, until, ["view.update"]);
        return yield* changedBy(last?.author ?? BY, last?.created_at ?? entry.created_at);
      }
      return yield* views.resetView(entry.target, previous, BY);
    });

  /** Undoes one entry. What is already as it was before it stays so: undoing it twice is safe. */
  const undo = (entry: ActivityEntry, until: number) =>
    Effect.gen(function* () {
      const id = entry.target;
      switch (entry.action) {
        case "note.create":
        case "note.import": {
          const row = yield* noteRow(id);
          if (!row || row.deleted_at !== null) return;
          yield* unlessChosenSince(entry, until, TRASHING);
          yield* unlessWrittenSince(entry);
          yield* unlessMovedSince(entry, until, row.parent_id);
          yield* unlessSharedSince(entry, until);
          yield* notes.delete(id, BY);
          return;
        }
        case "note.edit":
          yield* undoEdit(entry);
          return;
        case "note.delete": {
          const row = yield* noteRow(id);
          if (!row) yield* leave("deletedForGood");
          if (row?.deleted_at === null) return;
          yield* unlessChosenSince(entry, until, TRASHING);
          yield* notes.restore(id, BY);
          return;
        }
        case "note.restore": {
          const row = yield* noteRow(id);
          if (!row || row.deleted_at !== null) return;
          yield* unlessChosenSince(entry, until, TRASHING);
          yield* unlessWrittenSince(entry);
          yield* unlessSharedSince(entry, until);
          yield* notes.delete(id, BY);
          return;
        }
        case "note.share":
          yield* undoShare(entry, until);
          return;
        case "note.unshare":
          yield* live(yield* noteRow(id));
          if (yield* isThere("shares", id)) return;
          yield* unlessChosenSince(entry, until, SHARING);
          yield* shareAgain(entry);
          return;
        case "note.pin":
          if (!(yield* isThere("pins", id))) return;
          yield* live(yield* noteRow(id));
          yield* unlessChosenSince(entry, until, PINNING);
          yield* pins.unpin(id, BY);
          return;
        case "note.unpin":
          yield* live(yield* noteRow(id));
          if (yield* isThere("pins", id)) return;
          yield* unlessChosenSince(entry, until, PINNING);
          yield* pins.pin(id, BY);
          return;
        case "view.create": {
          const row = yield* viewRow(id);
          if (!row || row.deleted_at !== null) return;
          yield* unlessChosenSince(entry, until, VIEW_TRASHING);
          yield* unlessSetSince(entry, until);
          yield* views.deleteView(id, BY);
          return;
        }
        case "view.update":
          yield* undoViewUpdate(entry, until);
          return;
        case "view.delete": {
          const row = yield* viewRow(id);
          if (!row) yield* leave("deletedForGood");
          if (row?.deleted_at === null) return;
          yield* unlessChosenSince(entry, until, VIEW_TRASHING);
          yield* views.restoreView(id, BY);
          return;
        }
        case "view.restore": {
          const row = yield* viewRow(id);
          if (!row || row.deleted_at !== null) return;
          yield* unlessChosenSince(entry, until, VIEW_TRASHING);
          yield* unlessSetSince(entry, until);
          yield* views.deleteView(id, BY);
          return;
        }
        case "note.purge":
        case "view.purge":
          yield* leave("deletedForGood");
          return;
        default:
          entry.action satisfies never;
      }
    }).pipe(
      // What the writes themselves refuse. Found missing now, it went for good.
      Effect.catchTags({
        NoteNotFound: () => leave("deletedForGood"),
        ViewNotFound: () => leave("deletedForGood"),
        RevisionNotFound: () => leave("noEarlierVersion"),
        InvalidParent: () => leave("pageGone"),
        PinLimit: () => leave("pinLimit"),
        ViewExists: () => leave("nameTaken"),
        ViewInTrash: () => leave("nameTaken"),
        // Only a write sending If-Match is refused with it.
        NoteChanged: Effect.die,
      }),
    );

  return {
    /**
     * Undoes entries, the newest first, each by its inverse and as a write by the human, and marks
     * those it undid reviewed. One whose undoing would overwrite a later change, or can't be, is
     * left whole as it is, with why; the rest still go.
     */
    revert: (ids: readonly number[]) =>
      run(
        Effect.gen(function* () {
          // In the order they were first made: an edit folded into an earlier one moves that one's
          // date past what was done in between, which has to be undone before it.
          const entries = (yield* activity.entriesOf(ids)).toSorted((a, b) => b.id - a.id);
          const [last] = yield* sql<{ id: number }>`SELECT MAX(id) AS id FROM activity`;
          const undone: number[] = [];
          const needs_hand: Conflict[] = [];
          for (const entry of entries)
            yield* undo(entry, last!.id).pipe(
              // A transaction within: what a refusal interrupts leaves nothing half done.
              sql.withTransaction,
              Effect.andThen(Effect.sync(() => void undone.push(entry.id))),
              Effect.catchTag("LeftAlone", ({ reason, changed }) =>
                Effect.sync(() => {
                  if (reason === "changedSince" && decidedBefore(entry, entries))
                    undone.push(entry.id);
                  else needs_hand.push({ entry, reason, changed });
                }),
              ),
            );
          yield* activity.markReviewed(undone);
          const reverted = yield* activity.entriesOf(undone);
          return { reverted, needs_hand };
        }).pipe(sql.withTransaction),
      ),
  };
};
