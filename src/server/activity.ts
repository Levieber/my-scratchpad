// What the activity log's endpoints answer beyond the entries: what a change did, and what undoing
// some came to.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { Store } from "@/server/storage/store";
import {
  type ActivityChange,
  type ActivityEntry,
  isViewChange,
  REVERT_REASONS,
  type RevertResult,
} from "@/shared/activity";

import { revisionDiff } from "./note-diff";

/** What a note's creation or edit wrote; null for another change, or once its revision is gone. */
const diffOf = (store: Store["Service"], { target, detail }: ActivityEntry) =>
  Effect.gen(function* () {
    if (detail?.revision_id === undefined) return null;
    const to = yield* store.revision(target, detail.revision_id);
    return revisionDiff(Option.getOrNull(yield* store.previousRevision(target, to.id)), to);
  }).pipe(Effect.catchTag("RevisionNotFound", () => Effect.succeed(null)));

/** `GET /api/activity/:id`: an entry with what it changed. */
export const activityChange = Effect.fnUntraced(function* (
  store: Store["Service"],
  entry: ActivityEntry,
) {
  const onView = isViewChange(entry);
  return {
    entry,
    diff: onView ? null : yield* diffOf(store, entry),
    move: onView ? null : yield* store.pagesOf(entry),
    view: onView ? yield* store.settingsOf(entry) : null,
  } satisfies ActivityChange;
});

/** `POST /api/activity/revert`: what was undone, and what is left for a person to undo. */
export const revertActivity = Effect.fnUntraced(function* (
  store: Store["Service"],
  ids: readonly number[],
) {
  const { reverted, needs_hand } = yield* store.revert(ids);
  return {
    reverted,
    needs_hand: yield* Effect.forEach(needs_hand, ({ entry, reason, changed }) =>
      Effect.map(activityChange(store, entry), (change) => ({
        ...change,
        reason,
        message: REVERT_REASONS[reason],
        changed,
      })),
    ),
  } satisfies RevertResult;
});
