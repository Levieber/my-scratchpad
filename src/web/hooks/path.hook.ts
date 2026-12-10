import { skipToken, useQuery } from "@tanstack/react-query";

import { listedNote } from "@/web/hooks/notes.hook";
import { cachedNote } from "@/web/hooks/pages.hook";
import { api, type Note, Unauthorized } from "@/web/lib/api";
import { keys, POLL_MS, queryClient } from "@/web/lib/queries";

const EMPTY: never[] = [];

// A loop is refused by the server; this only stops a walk through data that predates that.
const DEEPEST = 32;

/** The note `id` as this device can best know it: the cache, the server, or a list read before. */
async function noteFor(id: string) {
  try {
    return await queryClient.query({
      queryKey: keys.note(id),
      queryFn: () => api.get(id),
      staleTime: POLL_MS,
    });
  } catch (e) {
    const known = listedNote(id);
    if (known && !(e instanceof Unauthorized)) return known;
    throw e;
  }
}

/** The pages from the top down to `id`, as the lists and trees read before hold them all. */
function readPath(id: string) {
  const lists = [...keys.notes, "children"];
  const path: Note[] = [];
  for (let at: string | null = id; at && path.length < DEEPEST;) {
    const page: Note | undefined =
      cachedNote(at) ??
      queryClient
        .getQueriesData<Note[]>({ queryKey: lists })
        .flatMap(([, list]) => list ?? [])
        .find((n) => n.id === at);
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
    queryKey: keys.path(note?.id ?? "", parent ?? ""),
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
