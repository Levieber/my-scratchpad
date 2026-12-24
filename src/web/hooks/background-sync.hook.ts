import { useEffect } from "react";

import { POLL_MS } from "@/web/lib/queries";
import { adoptLeftEdits, session } from "@/web/lib/session";
import { outbox } from "@/web/lib/storage";

/**
 * Sends what was left from last time, again the moment the connection returns, and on the poll
 * whatever the outbox still holds or a closed tab left (the reads poll themselves, lib/queries.ts).
 */
export function useBackgroundSync() {
  useEffect(() => {
    const retry = () => void adoptLeftEdits().then(session.sync);
    const tick = async () => {
      if (document.hidden) return;
      await adoptLeftEdits();
      if (outbox.all().length) void session.sync();
    };
    const poll = () => void tick();
    retry();
    const id = setInterval(poll, POLL_MS);
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);
}
