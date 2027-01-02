import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { toast } from "sonner";

import { type ActivityEntry, api, type RevertResult } from "@/app/ui/helpers/api";
import { handle, thenRead } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { refetchNotes } from "@/app/ui/helpers/refetch-notes";
import { inWholeSessions } from "@/modules/activity/domain/activity";
import { revertSummary, unreviewed } from "@/modules/activity/ui/helpers/agents";
import { session } from "@/modules/editor/ui/helpers/session";
import { t } from "@/shared/ui/helpers/lang";
import { Store } from "@/shared/ui/helpers/store";
import { wholeId } from "@/shared/ui/helpers/whole-id";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** How many changes are read at a time: as many as the API answers. */
const PAGE = 500;

/** How many of the agents' changes nobody has reviewed; undefined until first read. */
export const useUnreviewedCount = () =>
  useQuery({
    queryKey: keys.unreviewed,
    queryFn: api.unreviewedCount,
    refetchInterval: POLL_MS,
  }).data?.count;

/**
 * The agents' changes, newest first, as far back as was asked for, and always to the oldest one
 * nobody has reviewed: what the rail counts is on the page. A session is there once all of it is
 * read, so reviewing or undoing it is of the whole.
 */
export function useAgentActivity() {
  const count = useUnreviewedCount();
  const { data, hasNextPage, isFetching, isError, fetchNextPage } = useInfiniteQuery({
    queryKey: keys.agentActivity,
    queryFn: ({ pageParam }) => api.activity({ author: "agent", limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
    refetchInterval: POLL_MS,
  });
  const entries = useMemo(() => {
    const read = data?.pages.flat();
    if (!read || !hasNextPage) return read;
    const whole = inWholeSessions(read);
    return whole.length ? whole : undefined;
  }, [data, hasNextPage]);
  const missing = data !== undefined && (!entries || unreviewed(entries).length < (count ?? 0));
  useEffect(() => {
    if (missing && hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [missing, hasNextPage, isFetching, isError, fetchNextPage]);
  return { entries, hasMore: hasNextPage, loadMore: () => void fetchNextPage() };
}

/** What a change did, read once, as it is looked at: what it did then doesn't change. */
export const useChange = (entry: ActivityEntry, enabled: boolean) =>
  useQuery({
    queryKey: keys.change(entry.id, entry.created_at),
    queryFn: () => api.activityChange(entry.id),
    staleTime: "static",
    enabled,
  });

/** The last revert that left something to undo by hand, kept while the person goes and does it. */
const unfinished = new Store<RevertResult | null>(null);

export const useUnfinishedRevert = () => useStore(unfinished);

export const dismissRevert = () => unfinished.set(null);

const idsOf = (entries: readonly ActivityEntry[]) => entries.map((e) => e.id);

/** A revert that left nothing: what an earlier one left is still to do, but for what this undid. */
const settleUnfinished = ({ reverted }: RevertResult) => {
  const was = unfinished.get();
  const undone = new Set(idsOf(reverted));
  const needs_hand = was?.needs_hand.filter((c) => !undone.has(c.entry.id)) ?? [];
  unfinished.set(was && needs_hand.length ? { ...was, needs_hand } : null);
};

/** Undoes changes, unless the person has an edit the server doesn't know of. */
async function revertAll(entries: readonly ActivityEntry[]) {
  // What the person has written and not sent yet is a later edit too, which the server can't keep
  // from being overwritten until it knows of it.
  const sent = await session.sync();
  if (sent.status !== "done") {
    // Being offline, or without a token, is on screen already.
    if (sent.status === "error") toast.error(wholeId(t.agents.notReverted(sent.message)));
    return;
  }
  const result = await api.revertActivity(idsOf(entries));
  if (result.needs_hand.length) unfinished.set(result);
  else {
    settleUnfinished(result);
    toast.success(revertSummary(result.reverted.length, 0));
  }
}

const refetch = (...stale: (readonly unknown[])[]) =>
  Promise.all(stale.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

/** Reviewing and undoing changes: never optimistic, the server decides. */
export function useAgentActions() {
  const review = useMutation({
    mutationFn: (entries: readonly ActivityEntry[]) => api.reviewActivity(idsOf(entries)),
    onError: handle,
    onSettled: thenRead(() => refetch(keys.agentActivity, keys.unreviewed)),
  });
  const revert = useMutation({
    mutationFn: revertAll,
    onError: handle,
    // What was undone may be anything: notes, views, pins and links alike.
    onSettled: thenRead(() => Promise.all([refetchNotes(), refetch(keys.shares)])),
  });
  // A second click while one is on its way sends nothing.
  const busy = review.isPending || revert.isPending;
  /** Which of `entries` an action is on its way for, so the button that sent it can say so. */
  const working = (entries: readonly ActivityEntry[]) => {
    const ids = new Set(idsOf(entries));
    const touches = (sent: readonly ActivityEntry[] | undefined) =>
      sent?.some((e) => ids.has(e.id)) ?? false;
    return {
      review: review.isPending && touches(review.variables),
      revert: revert.isPending && touches(revert.variables),
    };
  };
  return {
    busy,
    working,
    review: (entries: readonly ActivityEntry[]) => {
      if (!busy) review.mutate(entries);
    },
    revert: (entries: readonly ActivityEntry[]) => {
      if (!busy) revert.mutate(entries);
    },
  };
}
