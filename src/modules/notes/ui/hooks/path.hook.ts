import { CancelledError, skipToken, useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api, type Note, Unauthorized } from "@/app/ui/helpers/api";
import { listedNote, cachedNote, keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import type { Pending } from "@/modules/offline/ui/helpers/outbox";
import { usePending } from "@/modules/offline/ui/hooks/pending.hook";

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

/** The page `id` and those above it, from the top down. */
async function pathTo(id: string) {
  const path: Note[] = [];
  for (let at: string | null = id; at && path.length < DEEPEST;) {
    const page: Note = await noteFor(at);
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
    queryFn: parent ? () => pathTo(parent) : skipToken,
    // What this device has read already, while it asks: going from a note to one beside it, the
    // pages above stay where they are shown.
    placeholderData: () => (parent ? readPath(parent) : undefined),
    refetchInterval: POLL_MS,
  });
  return parent ? (data ?? EMPTY) : EMPTY;
}

/** The nearest page above an edit that the server has, or null: those waiting here are known. */
function pageSent(p: Pending, waiting: ReadonlyMap<string, Pending>) {
  const seen = new Set<string>();
  let at = p.op === "save" ? (p.fields.parent_id ?? null) : null;
  for (
    let page = at && waiting.get(at);
    page && at && !seen.has(at);
    page = at && waiting.get(at)
  ) {
    if (page.op === "delete" || page.base) break;
    seen.add(at);
    at = page.fields.parent_id ?? null;
  }
  return at;
}

/**
 * Reads a note by what this device has, the pages above those waiting here among them: they are
 * asked for, and where such a note is shown follows once they are in.
 */
export function useReadHere() {
  const pending = usePending();
  const pages = useMemo(() => {
    const waiting = new Map(pending.map((p) => [p.id, p]));
    return [...new Set(pending.flatMap((p) => pageSent(p, waiting) ?? []))];
  }, [pending]);
  const read = useQueries({
    queries: pages.map((id) => ({
      queryKey: keys.path(null, id),
      queryFn: () => pathTo(id),
      staleTime: POLL_MS,
      refetchInterval: POLL_MS,
    })),
    combine: (results) => results.flatMap(({ data }) => data ?? []),
  });
  return useMemo(() => {
    const above = new Map(read.map((page) => [page.id, page]));
    return (id: string) => above.get(id) ?? cachedNote(id);
  }, [read]);
}
