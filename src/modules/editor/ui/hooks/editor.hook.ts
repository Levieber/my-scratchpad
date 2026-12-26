import { CancelledError, skipToken, useQuery } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";

import { api, isApiError, type Note, Unauthorized, unlessGone } from "@/app/ui/helpers/api";
import { handle } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { bodyRef } from "@/app/ui/hooks/focus";
import {
  finishOpeningNote,
  navigateCloseNote,
  navigateToNote,
  setOpeningNote,
} from "@/app/ui/hooks/route.hook";
import { session } from "@/modules/editor/ui/helpers/session";
import { missingNote } from "@/modules/notes/ui/helpers/missing-note";
import { listedNote } from "@/modules/notes/ui/hooks/notes.hook";
import { localNote } from "@/modules/offline/ui/helpers/pending";
import { adoptEdits, outbox } from "@/modules/offline/ui/helpers/storage";
import { useOnServer } from "@/modules/offline/ui/hooks/pending.hook";
import { Store } from "@/shared/ui/helpers/store";

/** The open note and its form, as the editor session has them (editor/ui/helpers/editor-session.ts). */
export const useEditor = () => useSyncExternalStore(session.subscribe, session.getSnapshot);

/**
 * Whether the person is in the note's text, which would change under the cursor: its body, or a
 * `pad-input` field, whose value the session doesn't have until it is left.
 */
const writing = () => {
  const at = document.activeElement;
  return (
    at !== null && (at === bodyRef.current || at.closest("[data-slot=pad-note-input]") !== null)
  );
};

/**
 * Takes over what this account's closed tabs left unsent. The open note shows its own at once,
 * unless the person is writing there: that one waits.
 */
export const adoptLeftEdits = () =>
  adoptEdits(
    (edit) => session.keeps(edit) || (writing() && edit.id === session.getSnapshot().current?.id),
    session.showLeft,
  );

/**
 * The note as the server has it. An edit the server accepts meanwhile cancels every read of notes
 * (`settle`, app/ui/helpers/queries.ts), this one too: it is asked again, not failed.
 */
const readNote = async (id: string): Promise<Note> => {
  try {
    return await queryClient.query({
      queryKey: keys.note(id),
      queryFn: () => api.get(id),
      retry: false,
    });
  } catch (e) {
    if (e instanceof CancelledError) return readNote(id);
    throw e;
  }
};

/** Loads a note from the server (or local cache offline) without pushing a history entry. */
export const loadNote = (id: string) => {
  setOpeningNote(id);
  return session
    .open(async () => {
      // An edit a closed tab left to this note is what it opens on.
      await adoptLeftEdits();
      try {
        return await readNote(id);
      } catch (e) {
        const p = outbox.get(id);
        const known = listedNote(id) ?? (p?.op === "save" ? localNote(id, p.fields) : undefined);
        if (known && !(e instanceof Unauthorized)) return known;
        throw e;
      }
    })
    .catch((e: unknown) => {
      // Said on the notes until dismissed, not in a toast that passes: asking again can't help.
      if (isApiError(e, "noteNotFound")) missingNote.set(true);
      else handle(e);
    })
    .finally(() => finishOpeningNote(id));
};

/**
 * Opens a note from user navigation (list, Home, Space, Rail, Shared, `[[link]]`), pushing a
 * browser history entry synchronously before fetching the note.
 */
export const openNote = (id: string) => {
  navigateToNote(id);
  return loadNote(id);
};

/** Closes the open note back to the notes list, flushing unsaved edits and pushing a history entry. */
export function closeNote() {
  session.close();
  navigateCloseNote();
}

/** The note waiting for the person to confirm its deletion (delete-dialog.tsx). */
export const deleting = new Store<Note | null>(null);

/**
 * Deletes a note from the list, or the open one, once the person confirms. A new note never
 * saved has nothing to lose: it goes at once.
 */
export function removeNote(note?: Note) {
  const target = note ?? session.getSnapshot().current;
  if (target) deleting.set(target);
  else session.remove();
}

/**
 * Keeps the open note current while it is shown: a write elsewhere (an agent, the CLI) comes in,
 * unless the person is in the body, where the text would change under the cursor. The session
 * takes only a version newer than its own (EditorSession.receive).
 */
export function useLiveOpenNote() {
  const { current } = useEditor();
  const id = useOnServer(current?.id);
  const { data, dataUpdatedAt } = useQuery({
    queryKey: keys.note(id ?? null),
    // Deleted elsewhere: nothing comes in; the editor keeps what it shows.
    queryFn: id ? () => unlessGone(api.get(id), null) : skipToken,
    refetchInterval: POLL_MS,
  });
  // Every answer, not only a changed one: one skipped while the person typed applies after.
  useEffect(() => {
    if (dataUpdatedAt > 0 && data && !writing()) session.receive(data);
  }, [data, dataUpdatedAt]);
}
