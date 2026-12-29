import { useMutation, useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import { api, isRefusal, type Note, Offline, type Share, unlessGone } from "@/app/ui/helpers/api";
import { done, handle, thenRead } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient, SAYS_WHY } from "@/app/ui/helpers/queries";
import { session } from "@/modules/editor/ui/helpers/session";
import { listedNote } from "@/modules/notes/ui/hooks/notes.hook";
import { useParentTitles } from "@/modules/notes/ui/hooks/pages.hook";
import { usePending } from "@/modules/offline/ui/hooks/pending.hook";
import { broughtIn } from "@/modules/sharing/ui/helpers/share-set";
import { sharedNote } from "@/modules/sharing/ui/helpers/shared-note";
import type { ShareInput } from "@/shared/domain/domain";
import { t } from "@/shared/ui/helpers/lang";
import { Store } from "@/shared/ui/helpers/store";

const EMPTY: Share[] = [];

/** What the share dialog has to know of a note, which a link in a list says too. */
export type Sharing = Pick<Note, "id" | "title">;

/** The note whose link the person is looking at (share-dialog.tsx). */
export const sharing = new Store<Sharing | null>(null);

export const shareNote = (note: Sharing) => {
  // What was just typed is part of what the dialog says a visitor gets.
  session.flush();
  sharing.set(note);
};

const useSharesQuery = () =>
  useQuery({ queryKey: keys.shares, queryFn: api.shares, refetchInterval: POLL_MS });

/** Every shared note's link, in the order shared; polled, as an agent or the CLI may share too. */
export const useShares = () => useSharesQuery().data ?? EMPTY;

/** Every shared note's link, or undefined while the first read is still in flight. */
export const useSharesData = () => useSharesQuery().data;

/** How many notes are shared right now; undefined while the first read is in flight. */
export const useShareCount = () => useSharesQuery().data?.length;

/**
 * The parent page (`id` and `title`) of each shared note that lives under one, keyed by `note_id`.
 * Read from cached notes where known, else from existing note/title endpoints without new APIs.
 */
export function useShareParents(
  shares: readonly Share[],
): ReadonlyMap<string, { id: string; title: string }> {
  const parentsByNote = useQueries({
    queries: shares.map((s) => ({
      queryKey: keys.note(s.note_id),
      queryFn: () => unlessGone(api.get(s.note_id), null),
      initialData: () => listedNote(s.note_id),
      staleTime: POLL_MS,
      refetchInterval: POLL_MS,
    })),
    combine: (results) =>
      new Map(
        shares.flatMap((s, i) => {
          const parentId = results[i]?.data?.parent_id;
          return parentId ? [[s.note_id, parentId] as const] : [];
        }),
      ),
  });
  const parentIds = useMemo(() => [...new Set(parentsByNote.values())], [parentsByNote]);
  const titles = useParentTitles(parentIds);
  return useMemo(() => {
    const map = new Map<string, { id: string; title: string }>();
    for (const [noteId, parentId] of parentsByNote) {
      const title = titles.get(parentId);
      if (title !== undefined) map.set(noteId, { id: parentId, title });
    }
    return map;
  }, [parentsByNote, titles]);
}

/** A note's link, if it has one. */
export function useShareOf() {
  const shares = useShares();
  const byNote = useMemo(() => new Map(shares.map((s) => [s.note_id, s])), [shares]);
  return useCallback((id: string | undefined) => (id ? byNote.get(id) : undefined), [byNote]);
}

/**
 * A note's link, the notes its embedded views show and what a visitor gets no text of, read while
 * its dialog is open, and again once the edits on their way are saved: of this note, or of one it shows.
 */
export const useSharePreview = (id: string) => {
  // Each save by itself: one the server refuses stays there, and must not hide that another landed.
  const saving = usePending().flatMap((p) => (p.op === "save" ? [`${p.id} ${p.seq}`] : []));
  return useQuery({
    queryKey: [...keys.sharePreview(id), saving],
    queryFn: () => api.sharePreview(id),
    // While it is read again, what the person is looking at stays, unless it is another note's. An
    // answer from before a save is never brought back.
    placeholderData: (last, of) => (of?.queryKey.includes(id) ? last : undefined),
    gcTime: 0,
  });
};

// Both settle into the list and every preview: a set shared or revoked changes other notes too.
const settled = () => queryClient.invalidateQueries({ queryKey: keys.shares });

/** Making and revoking links: never optimistic, since a link is only real once the server has it. */
export function useShareActions() {
  const share = useMutation({
    mutationFn: ({ id, asked }: { id: string; asked: ShareInput }) => api.share(id, asked),
    onError: handle,
    onSettled: thenRead(settled),
  });
  const standard = useMutation({
    mutationFn: ({ id }: { id: string; title: string }) => api.share(id, { address: "standard" }),
    onSuccess: (_, { title }) => done(t.share.previewsOn(title)),
    onError: handle,
    onSettled: thenRead(settled),
  });
  const unshare = useMutation({
    mutationFn: ({ id }: { id: string; title: string }) => api.unshare(id),
    onSuccess: (_, { title }) => done(t.share.stopped(title)),
    onError: handle,
    onSettled: thenRead(settled, ({ id, title }: { id: string; title: string }) => {
      const shared = queryClient.getQueryData<Share[]>(keys.shares);
      if (!shared) return undefined;
      return shared.some((s) => s.note_id === id) ? false : t.share.stopped(title);
    }),
  });
  const alone = useMutation({
    mutationFn: ({ id }: { id: string; title: string }) => api.unshareAlong(id),
    onSuccess: (_, { title }) => done(t.share.alone(title)),
    onError: handle,
    onSettled: thenRead(settled, ({ id, title }: { id: string; title: string }) => {
      const shared = queryClient.getQueryData<Share[]>(keys.shares);
      if (!shared) return undefined;
      return broughtIn(shared, id) ? false : t.share.alone(title);
    }),
  });
  const renew = useMutation({
    mutationFn: ({ id }: { id: string; title: string }) => api.renewShare(id, "private"),
    onSuccess: (_, { title }) => done(t.share.renewed(title)),
    onError: handle,
    onSettled: thenRead(settled),
  });
  return {
    /** Ends the note's link for a new one, private: its secret where no host logs it. */
    renew: (id: string, title: string) => renew.mutate({ id, title }),
    /** Gives the link it has a standard address, for previews: whoever holds it still can read it. */
    showPreviews: (id: string, title: string) => standard.mutate({ id, title }),
    /** `asked`: what to share with it, and its link's address. */
    share: (id: string, asked: ShareInput) => share.mutateAsync({ id, asked }).catch(() => null),
    /** Resolves whether the link is gone, so a dialog closes only then. */
    unshare: (id: string, title: string) =>
      unshare.isPending
        ? Promise.resolve(false)
        : unshare.mutateAsync({ id, title }).then(
            () => true,
            () => false,
          ),
    /** Ends the links that the note's brought in, and keeps its own. */
    shareAlone: (id: string, title: string) => alone.mutate({ id, title }),
    busy:
      share.isPending ||
      standard.isPending ||
      unshare.isPending ||
      alone.isPending ||
      renew.isPending,
    /** The note whose link is being made or revoked, so its own button can say so. */
    making: share.isPending ? share.variables.id : undefined,
    /** The one being given a standard address. */
    standardizing: standard.isPending ? standard.variables.id : undefined,
    renewing: renew.isPending ? renew.variables.id : undefined,
    /** The one whose brought-in links are being ended. */
    leavingAlone: alone.isPending ? alone.variables.id : undefined,
    revoking: unshare.isPending ? unshare.variables.id : undefined,
  };
}

/** Copies a link, or says how to when the browser won't (an address that isn't secure). */
export async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success(t.share.copied, { id: "link-copied" });
  } catch {
    toast.error(t.share.copyFailed, { id: "link-copied" });
  }
}

export type SharedProblem = "gone" | "offline" | "failed";

/**
 * A shared note, for its visitor, and why it can't be shown: `gone` when the server says there is
 * nothing at the link (revoked, deleted), which asking again won't change. Looking again on focus
 * shows the note as it is now. `retry` asks again, the problem staying until there is an answer.
 */
export function useSharedNote(token: string) {
  const [asked, setAsked] = useState<SharedProblem | null>(null);
  const { data, error, refetch } = useQuery({
    queryKey: keys.shared(token),
    queryFn: () => sharedNote(token),
    meta: SAYS_WHY,
    retry: (failures, e) => !isRefusal(e) && failures < 2,
  });
  const found: SharedProblem | null = !error
    ? null
    : isRefusal(error)
      ? "gone"
      : error instanceof Offline
        ? "offline"
        : "failed";
  const retry = () => {
    setAsked(found);
    void refetch().finally(() => setAsked(null));
  };
  return { note: data, problem: asked ?? found, retry, retrying: asked !== null } as const;
}
