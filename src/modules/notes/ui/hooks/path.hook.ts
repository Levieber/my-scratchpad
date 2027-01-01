import { CancelledError, skipToken, useQuery } from "@tanstack/react-query";

import { api, type Note, Unauthorized } from "@/app/ui/helpers/api";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { listedNote } from "@/modules/notes/ui/hooks/notes.hook";
import { cachedNote } from "@/modules/notes/ui/hooks/pages.hook";

const EMPTY: never[] = [];

// A loop is refused by the server; this only stops a walk through data that predates that.
const DEEPEST = 32;

/** The note `id` as this device can best know it: the cache, the server, or a list read before. */
export async function noteFor(id: string): Promise<Note> {
  try {
    return await queryClient.query({
      queryKey: keys.note(id),
      queryFn: () => api.get(id),
      staleTime: POLL_MS,
    });
  } catch (e) {
    // A write dropped it (`settle`, app/ui/helpers/queries.ts): one of this very page cached what it
    // saved, and asking again instead could go on for as long as the saves do.
    if (e instanceof CancelledError)
      return queryClient.getQueryData<Note>(keys.note(id)) ?? noteFor(id);
    const known = listedNote(id);
    if (known && !(e instanceof Unauthorized)) return known;
    throw e;
  }
}

/** The pages from the top down to `id`, where this device has read them all. */
function readPath(id: string) {
  const path: Note[] = [];
  for (let at: string | null = id; at && path.length < DEEPEST;) {
    const page: Note | undefined = cachedNote(at);
    if (!page) return undefined;
    path.unshift(page);
    at = page.parent_id;
  }
  return path;
}

/** The pages above `note`, from the top down: what its breadcrumbs show. */
export function usePath(note: Note | null) {
  const parent = note?.parent_id;
  const { data } = useQuery({
    queryKey: keys.path(note?.id ?? null, parent ?? null),
    queryFn: parent
      ? async () => {
          const path: Note[] = [];
          for (let id: string | null = parent; id && path.length < DEEPEST;) {
            const page: Note = await noteFor(id);
            path.unshift(page);
            id = page.parent_id;
          }
          return path;
        }
      : skipToken,
    // What this device has read already, while it asks: going from a note to one beside it, the
    // pages above stay where they are shown.
    placeholderData: () => (parent ? readPath(parent) : undefined),
    refetchInterval: POLL_MS,
  });
  return parent ? (data ?? EMPTY) : EMPTY;
}
