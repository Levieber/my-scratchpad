// Tracks a note rename across autosaves so the editor can offer to update [[Old title]] links
// even if autosave fires several times while the person finishes typing the new title. Pure, so
// it is tested without React.
import { sameTitle } from "@/modules/notes/domain/links";

/** A rename waiting for the person to accept or dismiss link updates. */
export type PendingRename = { noteId: string; from: string };

/**
 * Updates the tracked rename after a note's save settles: starts tracking when a title changes,
 * keeps the original title across follow-up autosaves while typing the new title, and clears if
 * the title returns to the original one.
 */
export function nextPendingRename(
  current: PendingRename | null,
  save: { noteId: string; oldTitle: string; newTitle: string },
): PendingRename | null {
  if (current && current.noteId === save.noteId) {
    if (sameTitle(save.newTitle, current.from)) return null;
    return current;
  }
  if (sameTitle(save.oldTitle, save.newTitle)) return null;
  return { noteId: save.noteId, from: save.oldTitle };
}
