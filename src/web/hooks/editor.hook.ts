import { skipToken, useQuery } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";

import { bodyRef } from "@/web/hooks/focus";
import { listedNote } from "@/web/hooks/notes.hook";
import { useOnServer } from "@/web/hooks/pending.hook";
import {
  finishOpeningNote,
  navigateCloseNote,
  navigateToNote,
  setOpeningNote,
} from "@/web/hooks/route.hook";
import { api, isApiError, type Note, Unauthorized, unlessGone } from "@/web/lib/api";
import { handle } from "@/web/lib/failures";
import { missingNote } from "@/web/lib/missing-note";
import { localNote } from "@/web/lib/pending";
import { keys, POLL_MS, queryClient } from "@/web/lib/queries";
import { adoptLeftEdits, session } from "@/web/lib/session";
import { outbox } from "@/web/lib/storage";
import { Store } from "@/web/lib/store";

/** The open note and its form, as the editor session has them (lib/editor-session.ts). */
export const useEditor = () => useSyncExternalStore(session.subscribe, session.getSnapshot);

/** Loads a note from the server (or local cache offline) without pushing a history entry. */
export const loadNote = (id: string) => {
  setOpeningNote(id);
  return session
    .open(async () => {
      // An edit a closed tab left to this note is what it opens on.
      await adoptLeftEdits();
      try {
        return await queryClient.query({
          queryKey: keys.note(id),
          queryFn: () => api.get(id),
          retry: false,
        });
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
    if (dataUpdatedAt > 0 && data && document.activeElement !== bodyRef.current)
      session.receive(data);
  }, [data, dataUpdatedAt]);
}
