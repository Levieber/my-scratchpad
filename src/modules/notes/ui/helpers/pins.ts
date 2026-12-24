// Whether a note can be pinned or unpinned right now, and the hint that says why not. The editor
// and the list share it, so both refuse for the same reasons in the same words.
import { MAX_PINS } from "@/modules/notes/domain/pins";
import { t } from "@/shared/ui/helpers/lang";

export type PinState = { pinned: boolean; disabled: boolean; hint: string };

export function pinState(
  id: string | undefined,
  pinnedIds: ReadonlySet<string>,
  /** Notes made here that the server hasn't seen: it can't pin what it doesn't have. */
  unsyncedIds: ReadonlySet<string>,
): PinState {
  const pinned = id !== undefined && pinnedIds.has(id);
  if (pinned) return { pinned, disabled: false, hint: t.pins.unpinHint };
  if (id === undefined || unsyncedIds.has(id))
    return { pinned, disabled: true, hint: t.pins.unsynced };
  if (pinnedIds.size >= MAX_PINS)
    return {
      pinned,
      disabled: true,
      hint: t.pins.limit(MAX_PINS),
    };
  return { pinned, disabled: false, hint: t.pins.pinHint };
}

/**
 * The pinned list once `note` is pinned (`pin`) or unpinned: the same note is never listed twice,
 * however often it is pinned (a double click lands two pins before the list re-renders).
 */
export function withPin<N extends { id: string }>(pins: readonly N[], note: N, pin: boolean): N[] {
  const others = pins.filter((n) => n.id !== note.id);
  return pin ? (others.length === pins.length ? [...pins, note] : [...pins]) : others;
}
