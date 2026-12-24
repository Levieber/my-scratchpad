import { useMutation } from "@tanstack/react-query";

import { api, type Note, TimedOut } from "@/app/ui/helpers/api";
import { handle } from "@/app/ui/helpers/failures";
import { keys, queryClient } from "@/app/ui/helpers/queries";
import { pinState, withPin } from "@/modules/notes/ui/helpers/pins";
import { usePins } from "@/modules/notes/ui/hooks/notes.hook";
import { useUnsyncedIds } from "@/modules/offline/ui/hooks/pending.hook";

/** Whether a note can be pinned or unpinned right now (notes/ui/helpers/pins.ts). */
export function usePinOf() {
  const pinned = usePins();
  const unsynced = useUnsyncedIds();
  const ids = new Set(pinned.map((n) => n.id));
  return (id: string | undefined) => pinState(id, ids, unsynced);
}

/** Shown at once, then corrected by what the server says; a refusal puts the list back. */
export function usePinToggle() {
  const pinned = usePins();
  const { mutate } = useMutation({
    mutationFn: ({ note, unpin }: { note: Note; unpin: boolean }) =>
      unpin ? api.unpin(note.id) : api.pin(note.id),
    onMutate: async ({ note, unpin }) => {
      await queryClient.cancelQueries({ queryKey: keys.pins });
      const before = queryClient.getQueryData<Note[]>(keys.pins);
      queryClient.setQueryData<Note[]>(keys.pins, (p = []) => withPin(p, note, !unpin));
      return { before };
    },
    onError: (e, _, context) => {
      // A pin that got no answer may have happened: it stays as shown, and the read after it says.
      if (!(e instanceof TimedOut)) queryClient.setQueryData(keys.pins, context?.before);
      handle(e);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.pins }),
        queryClient.invalidateQueries({ queryKey: keys.spaces }),
      ]),
  });
  // Pinned or not as the cache has it now, not as of the last render: a second press before the
  // list re-renders toggles back rather than pinning again.
  return (note: Note) => {
    const now = queryClient.getQueryData<Note[]>(keys.pins) ?? pinned;
    mutate({ note, unpin: now.some((n) => n.id === note.id) });
  };
}
