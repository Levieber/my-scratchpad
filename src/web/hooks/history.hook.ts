import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { api, type FullRevision, Offline, TimedOut, type Revision } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { keys, queryClient } from "@/web/lib/queries";

// History is read when asked for, never polled: it opens on what was just saved (the editor
// syncs first), and it is gone the moment the note is edited again.

export const useRevisions = (id: string) =>
  useQuery({ queryKey: keys.revisions(id), queryFn: () => api.revisions(id) });

// A revision, and what it changed, are kept once read for as long as it is the same: the latest
// one changes in place when its author saves again within the window (or is dropped, and its id
// given to the next), so both are keyed by when it was last written as well as by its id. One
// before it can't change: only the latest folds.
type RevisionRef = Pick<Revision, "id" | "updated_at">;

/** What a revision changed; nothing to ask until one is chosen. */
export const useDiff = (id: string, rev: RevisionRef | null) =>
  useQuery({
    queryKey: keys.diff(id, rev?.id ?? null, rev?.updated_at ?? null),
    queryFn: rev === null ? skipToken : () => api.diff(id, rev.id),
    staleTime: "static",
  });

const revision = (id: string, rev: RevisionRef | null) =>
  queryOptions({
    queryKey: keys.revision(id, rev?.id ?? null, rev?.updated_at ?? null),
    queryFn: rev === null ? skipToken : () => api.revision(id, rev.id),
    staleTime: "static",
  });

/** A revision whole, to read it; nothing to ask until one is chosen. */
export const useRevision = (id: string, rev: RevisionRef | null) => useQuery(revision(id, rev));

/** A revision whole, to restore it: the one just read, if it was. */
export const loadRevision = (id: string, rev: RevisionRef) => queryClient.query(revision(id, rev));

/**
 * Restoring `entry`: `restore` loads it (the one just read, if it was) and hands it to
 * `onRestore`, once at a time; `restoring` is the wait, `error` why it failed until `clear`.
 */
export function useRestore(
  id: string,
  entry: RevisionRef | undefined,
  onRestore: (revision: FullRevision) => void,
) {
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const restore = async () => {
    if (!entry || restoring) return;
    setRestoring(true);
    try {
      onRestore(await loadRevision(id, entry));
    } catch (e) {
      setError(e);
    } finally {
      setRestoring(false);
    }
  };
  return { restore, restoring, error, clear: () => setError(null) };
}

/** Why history isn't shown, for the person. */
export const historyError = (e: unknown) =>
  e instanceof Offline
    ? t.history.offline
    : e instanceof TimedOut
      ? t.shell.timedOut
      : e instanceof Error
        ? e.message
        : String(e);
