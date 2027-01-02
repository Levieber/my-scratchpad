import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";

import { api, type Note, type View } from "@/app/ui/helpers/api";
import { listPath } from "@/app/ui/helpers/api-query";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { type Computing, NO_COMPUTING } from "@/modules/blocks/ui/helpers/computing";
import { withPending } from "@/modules/offline/ui/helpers/pending";
import { useCached } from "@/modules/offline/ui/hooks/cached.hook";
import { usePending } from "@/modules/offline/ui/hooks/pending.hook";

/**
 * The list for a search, as it will be once the outbox is sent (`withPending`, applied on every
 * read, so an answer from before an edit never shows over it). While a new search, or a longer
 * page of it, loads, the last one stays on screen (`loading`); `stale` says those notes answer an
 * earlier search or sort, not this one (a longer page of the same search is not stale, nor is a
 * poll). Until an answer (`answered`) an empty list says nothing of the notes; a refused read is
 * no answer.
 */
export function useNotes(
  q: string,
  limit: number,
  space: string | null = null,
  zone?: string,
  sort?: string,
  records = false,
  computing: Computing = NO_COMPUTING,
) {
  const pending = usePending();
  const select = useCallback(
    (list: Note[]) => ({
      // A note made here has no Space the server has said yet: it shows with every Space.
      notes: withPending(list, pending, !q && !space),
      canLoadMore: list.length >= limit,
    }),
    [pending, q, limit, space],
  );
  const args = {
    q,
    limit,
    space,
    records,
    ...(zone && { zone }),
    ...(sort && { sort }),
    ...(computing.formula.length && computing),
  };
  const path = listPath(args);
  // Everything that makes the answer another one, but its length: the last search that was answered.
  const asked = JSON.stringify([q, space, zone, sort, records, computing]);
  const [answeredFor, setAnsweredFor] = useState(asked);
  const query = useQuery({
    queryKey: keys.list(q, limit, space, zone, sort, records, computing),
    queryFn: () => api.list(args),
    placeholderData: keepPreviousData,
    refetchInterval: POLL_MS,
    select,
  });
  const { data, isPlaceholderData } = query;
  const cachedList = useCached<Note[]>(data === undefined ? path : null, EMPTY);
  const cached = useMemo(
    () => (cachedList.length > 0 ? select(cachedList) : undefined),
    [cachedList, select],
  );
  // Set while rendering, as React allows for state that follows what is rendered.
  if (data !== undefined && !isPlaceholderData && answeredFor !== asked) setAnsweredFor(asked);
  const shown = data ?? cached;
  return {
    ...(shown ?? { notes: [], canLoadMore: false }),
    stale:
      data !== undefined
        ? isPlaceholderData && answeredFor !== asked
        : cached !== undefined && query.isFetching,
    // An empty list kept from the last search, or from the cache, while this one loads is no answer.
    answered:
      (data !== undefined && !(isPlaceholderData && data.notes.length === 0)) ||
      cached !== undefined,
    loading: data === undefined || isPlaceholderData,
  };
}

/** How many notes a search finds; undefined until the server says, or while `q` is null. */
export const useCount = (q: string | null, space: string | null = null, records = false) =>
  useQuery({
    queryKey: keys.count(q, space, records),
    queryFn: q === null ? skipToken : () => api.count(q, space, records),
    refetchInterval: POLL_MS,
    select: (answer) => answer.count,
  }).data;

const EMPTY: never[] = [];

/**
 * The pinned notes' ids, where the notes are yours to ask about: a shared note's page has no
 * token, so there it asks nothing and none are pinned.
 */
export function usePinnedIds(yours: boolean): ReadonlySet<string> {
  const { data } = useQuery({
    queryKey: keys.pins,
    queryFn: api.pins,
    enabled: yours,
    refetchInterval: POLL_MS,
    select: (pins: Note[]) => pins.map((n) => n.id),
  });
  return useMemo(() => new Set(data), [data]);
}

/** The pinned notes, as they will be once the outbox is sent. */
export function usePins() {
  const pending = usePending();
  const select = useCallback((pins: Note[]) => withPending(pins, pending, false), [pending]);
  const { data } = useQuery({
    queryKey: keys.pins,
    queryFn: api.pins,
    refetchInterval: POLL_MS,
    select,
  });
  const cached = useCached<Note[]>(data === undefined ? "/api/pins" : null, EMPTY);
  return useMemo(
    () => data ?? (cached.length > 0 ? select(cached) : EMPTY),
    [data, cached, select],
  );
}

/** The tags in use, most used first; undefined until the server says. */
export const useTagsData = () =>
  useQuery({ queryKey: keys.tags, queryFn: api.tags, refetchInterval: POLL_MS }).data;

/** The same, empty until then: for what only suggests them. */
export const useTags = () => useTagsData() ?? EMPTY;

/** The properties in use, their names, types and values; undefined until the server says. */
export const usePropertiesData = () =>
  useQuery({ queryKey: keys.properties, queryFn: api.properties, refetchInterval: POLL_MS }).data;

/** The same, empty until then: for a note's property rows. */
export const useProperties = () => usePropertiesData() ?? EMPTY;

export const useViewsQuery = () =>
  useQuery({ queryKey: keys.views, queryFn: api.views, refetchInterval: POLL_MS });

/** The saved views; an empty list says nothing until the server has answered. */
export function useViews() {
  const query = useViewsQuery();
  const { data } = query;
  const cached = useCached<View[]>(data === undefined ? "/api/views" : null, EMPTY);
  const provisional = data === undefined && cached.length > 0;
  return {
    views: data ?? (provisional ? cached : EMPTY),
    answered: data !== undefined,
    stale: provisional && query.isFetching,
  };
}

/** A note any list read so far holds, for when the server can't be asked. */
export const listedNote = (id: string) => listedNotes().find((n) => n.id === id);

/** The notes in every list and page tree read here, one in several of them as often. */
export const listedNotes = () =>
  ["list", "children"]
    .flatMap((kind) => queryClient.getQueriesData<Note[]>({ queryKey: [...keys.notes, kind] }))
    .flatMap(([, list]) => list ?? []);

/** How many times the lists here were read, which changes when what `listedNotes` gives may. */
export const listsRead = () =>
  ["list", "children"]
    .flatMap((kind) => queryClient.getQueryCache().findAll({ queryKey: [...keys.notes, kind] }))
    .reduce((reads, { state }) => reads + state.dataUpdateCount, 0);
