// What `GET /api/notes/:id/diff` answers: two revisions of a note and what differs between them.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { positiveInt, refuse } from "@/app/server/http";
import type { UserStoreShape } from "@/app/storage/store";
import { unifiedDiff } from "@/shared/diff/unified";
import {
  type ChangedField,
  type FieldChange,
  type FullRevision,
  type NoteDiff,
  withoutBody,
} from "@/shared/domain/domain";
import { ruled } from "@/shared/domain/rules";

/** How `field` changed between two revisions (`from` null: none yet), or undefined if it didn't. */
function change<F extends ChangedField>(
  field: F,
  from: FullRevision | null,
  to: FullRevision,
): FieldChange<F> | undefined {
  const before = from ? from[field] : null;
  return JSON.stringify(before) === JSON.stringify(to[field])
    ? undefined
    : { from: before, to: to[field] };
}

/** Which of the fields besides the body differ between two revisions (`from` null: none yet). */
function fieldChanges(from: FullRevision | null, to: FullRevision): NoteDiff["changes"] {
  const title = change("title", from, to);
  const tags = change("tags", from, to);
  return { ...(title && { title }), ...(tags && { tags }) };
}

const revisionLabel = (r: FullRevision | null) =>
  r ? `revision ${r.id} (${r.updated_at}, ${r.author})` : "empty";

/** `to` against `from` (null: the empty note before any), as a diff. */
export const revisionDiff = (from: FullRevision | null, to: FullRevision): NoteDiff => ({
  note_id: to.note_id,
  from: from && withoutBody(from),
  to: withoutBody(to),
  changes: fieldChanges(from, to),
  diff: unifiedDiff(from?.body ?? "", to.body, [revisionLabel(from), revisionLabel(to)]),
});

/**
 * Two revisions of a note: `to` (default the latest) against `from` (default the one before
 * `to`), or against the note as it was at `since`, to see what changed after a given time.
 */
export const noteDiff = Effect.fnUntraced(function* (
  store: UserStoreShape,
  noteId: string,
  p: URLSearchParams,
) {
  yield* store.get(noteId);
  const fromId = yield* positiveInt(p, "from");
  const toId = yield* positiveInt(p, "to");
  const sinceParam = p.get("since");
  if (sinceParam !== null && fromId !== undefined)
    return yield* refuse("invalidParam", 400, ruled("fromOrSince"));
  const sinceTime = sinceParam === null ? undefined : Date.parse(sinceParam);
  if (sinceTime !== undefined && Number.isNaN(sinceTime))
    return yield* refuse("invalidParam", 400, ruled("notDateTime", "since"));

  const to =
    toId === undefined
      ? yield* Effect.flatMap(store.latestRevision(noteId), (latest) =>
          Option.match(latest, {
            onNone: () => Effect.fail(refuse("revisionNotFound", 404)),
            onSome: Effect.succeed,
          }),
        )
      : yield* store.revision(noteId, toId);
  const from =
    fromId !== undefined
      ? yield* store.revision(noteId, fromId)
      : Option.getOrNull(
          yield* sinceTime !== undefined
            ? store.latestRevision(noteId, new Date(sinceTime).toISOString())
            : store.previousRevision(noteId, to.id),
        );
  return revisionDiff(from, to);
});
