import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { toast } from "sonner";

import { inWholeSessions } from "@/shared/activity";
import { useStore } from "@/web/hooks/store.hook";
import { revertSummary, unreviewed } from "@/web/lib/agents";
import { type ActivityEntry, api, type RevertResult } from "@/web/lib/api";
import { handle } from "@/web/lib/failures";
import { keys, POLL_MS, queryClient, refetchNotes } from "@/web/lib/queries";
import { session } from "@/web/lib/session";
import { Store } from "@/web/lib/store";

/** How many changes are read at a time. */
const PAGE = 200;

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

/** What a change did, read once it is looked at. */
export const useChange = (entry: ActivityEntry, enabled: boolean) =>
  useQuery({
    queryKey: keys.change(entry.id, entry.created_at),
    queryFn: () => api.activityChange(entry.id),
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

/** Reviewing and undoing changes: never optimistic, the server decides. */
export function useAgentActions() {
  const { mutate, isPending } = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onError: handle,
    // What was undone may be anything: notes, views, pins and links alike.
    onSettled: () =>
      Promise.all([refetchNotes(), queryClient.invalidateQueries({ queryKey: keys.shares })]),
  });
  return {
    busy: isPending,
    review: (entries: readonly ActivityEntry[]) => mutate(() => api.reviewActivity(idsOf(entries))),
    revert: (entries: readonly ActivityEntry[]) =>
      mutate(async () => {
        // What the person has written and not sent yet is a later edit too, which the server
        // can't keep from being overwritten until it knows of it.
        const sent = await session.sync();
        if (sent.status !== "done") {
          // Being offline, or without a token, is on screen already.
          if (sent.status === "error")
            toast.error(
              `Nothing was reverted: an edit of yours couldn't be saved. ${sent.message}`,
            );
          return;
        }
        const result = await api.revertActivity(idsOf(entries));
        if (result.needs_hand.length) unfinished.set(result);
        else {
          settleUnfinished(result);
          toast(revertSummary(result.reverted.length, 0));
        }
      }),
  };
}
