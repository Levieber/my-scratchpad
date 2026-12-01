import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { openNote } from "@/web/hooks/editor.hook";
import { api, type Note } from "@/web/lib/api";
import { handle } from "@/web/lib/failures";
import { keys, POLL_MS, refetchNotes } from "@/web/lib/queries";
import { session } from "@/web/lib/session";

/** How long a delete offers Undo; Settings › Recently deleted has it for 30 days after. */
const UNDO_MS = 10_000;

/** Recently deleted: polled, as an agent or the CLI may delete or restore too. */
export const useTrash = () =>
  useQuery({ queryKey: keys.trash, queryFn: api.trash, refetchInterval: POLL_MS }).data;

/**
 * A toast saying what was deleted, with Undo for a few seconds. `undo` runs once the delete has
 * reached the server (`deleted`), since only then is there something to restore.
 */
export function offerUndo(
  message: string,
  deleted: Promise<unknown>,
  undo: () => Promise<unknown>,
) {
  // A delete that failed was already reported where it was made; Undo then has nothing to undo.
  deleted.catch(() => {});
  toast(message, {
    duration: UNDO_MS,
    action: {
      label: "Undo",
      onClick: () =>
        void deleted
          .then(undo)
          .then(() => refetchNotes())
          .catch(handle),
    },
  });
}

/** After the person confirmed a note's delete (delete-dialog.tsx): it goes, with Undo offered. */
export function deleteNote(note: Note) {
  session.remove(note);
  offerUndo(`Deleted "${note.title || "Untitled"}"`, session.sync(), async () => {
    await api.restore(note.id);
    void openNote(note.id);
  });
}

/** Restoring and ending what is in Recently deleted: never optimistic, the server decides. */
export function useTrashActions() {
  const { mutate, isPending } = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onError: handle,
    onSettled: () => refetchNotes(),
  });
  return {
    busy: isPending,
    restoreNote: (id: string) => mutate(() => api.restore(id)),
    restoreView: (id: string) => mutate(() => api.restoreView(id)),
    purgeNote: (id: string) => mutate(() => api.purge(id)),
    purgeView: (id: string) => mutate(() => api.purgeView(id)),
  };
}
