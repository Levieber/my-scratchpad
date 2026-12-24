import { useMemo, useSyncExternalStore } from "react";

import { outbox } from "@/modules/offline/ui/helpers/storage";

/** Edits and deletes the server doesn't have yet (offline/ui/helpers/outbox.ts). */
export const usePending = () => useSyncExternalStore(outbox.subscribe, outbox.all, outbox.all);

/** Notes made here that the server hasn't seen: it has no history, pins or picks for them. */
export function useUnsyncedIds() {
  const pending = usePending();
  return useMemo(
    () => new Set(pending.flatMap((p) => (p.op === "save" && !p.base ? [p.id] : []))),
    [pending],
  );
}

/** `id` unless it is a note made here and not synced yet, which the server can't answer for. */
export function useOnServer(id: string | null | undefined) {
  const unsynced = useUnsyncedIds();
  return id && !unsynced.has(id) ? id : undefined;
}
