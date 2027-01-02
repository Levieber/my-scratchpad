import { useEffect, useState } from "react";

import { keptNoteIds, readCached } from "@/modules/offline/ui/helpers/offline-cache";

/**
 * What the service worker last cached for `path` (`GET /api/…`), read once while a query has no
 * in-memory answer yet (`path` is null once answered). Returns `fallback` until the cache answers
 * or when nothing was cached.
 */
export function useCached<T>(path: string | null, fallback: T): T {
  const [entry, setEntry] = useState<{ path: string; data: T } | null>(null);
  useEffect(() => {
    if (!path) return undefined;
    let cancelled = false;
    void readCached<T>(path).then((data) => {
      if (!cancelled && data !== undefined) setEntry({ path, data });
    });
    return () => {
      cancelled = true;
    };
  }, [path]);
  return path !== null && entry?.path === path ? entry.data : fallback;
}

/** The notes that open without a server (`keptNoteIds`), read once `offline`; undefined until then. */
export function useKeptNotes(offline: boolean) {
  const [kept, setKept] = useState<ReadonlySet<string>>();
  useEffect(() => {
    if (!offline) return undefined;
    let cancelled = false;
    void keptNoteIds().then((ids) => {
      if (!cancelled) setKept(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [offline]);
  return offline ? kept : undefined;
}
