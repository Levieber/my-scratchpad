import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { toast } from "sonner";

import { api, ApiError, type Note, Offline, type Share, sharedNote } from "@/web/lib/api";
import { handle } from "@/web/lib/failures";
import { keys, POLL_MS, queryClient } from "@/web/lib/queries";
import { Store } from "@/web/lib/store";

const EMPTY: Share[] = [];

/** The note whose link the person is looking at (share-dialog.tsx). */
export const sharing = new Store<Note | null>(null);

export const shareNote = (note: Note) => sharing.set(note);

/** Every shared note's link, in the order shared; polled, as an agent or the CLI may share too. */
export const useShares = () =>
  useQuery({ queryKey: keys.shares, queryFn: api.shares, refetchInterval: POLL_MS }).data ?? EMPTY;

/** A note's link, if it has one. */
export function useShareOf() {
  const shares = useShares();
  const byNote = useMemo(() => new Map(shares.map((s) => [s.note_id, s])), [shares]);
  return useCallback((id: string | undefined) => (id ? byNote.get(id) : undefined), [byNote]);
}

/** A note's link and the notes its embedded views show, read while its dialog is open. */
export const useSharePreview = (id: string) =>
  useQuery({ queryKey: keys.sharePreview(id), queryFn: () => api.sharePreview(id) });

// Both settle into the list and every preview: a set shared or revoked changes other notes too.
const settled = () => queryClient.invalidateQueries({ queryKey: keys.shares });

/** Making and revoking links: never optimistic, since a link is only real once the server has it. */
export function useShareActions() {
  const share = useMutation({
    mutationFn: ({ id, with_ }: { id: string; with_: { embeds: boolean; links: boolean } }) =>
      api.share(id, with_),
    onError: handle,
    onSettled: settled,
  });
  const unshare = useMutation({
    mutationFn: (id: string) => api.unshare(id),
    onError: handle,
    onSettled: settled,
  });
  return {
    /** `with_`: also share what its embedded views show, and the notes it links to. */
    share: (id: string, with_ = { embeds: false, links: false }) =>
      share.mutateAsync({ id, with_ }).catch(() => null),
    unshare: (id: string) => unshare.mutate(id),
    busy: share.isPending || unshare.isPending,
  };
}

/** Copies a link, or says how to when the browser won't (an address that isn't secure). */
export async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied", { id: "link-copied" });
  } catch {
    toast.error("Couldn't copy: select the link and copy it", { id: "link-copied" });
  }
}

/**
 * A shared note, for its visitor, and why it can't be shown: `gone` when the server says there is
 * nothing at the link (revoked, deleted), which asking again won't change. Looking again on focus
 * shows the note as it is now.
 */
export function useSharedNote(token: string) {
  const { data, error } = useQuery({
    queryKey: keys.shared(token),
    queryFn: () => sharedNote(token),
    retry: (failures, e) => !(e instanceof ApiError) && failures < 2,
  });
  const problem = !error
    ? null
    : error instanceof ApiError
      ? "gone"
      : error instanceof Offline
        ? "offline"
        : "failed";
  return { note: data, problem } as const;
}
