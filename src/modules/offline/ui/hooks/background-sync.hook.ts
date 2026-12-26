import { useEffect } from "react";

import { POLL_MS } from "@/app/ui/helpers/queries";
import { session } from "@/modules/editor/ui/helpers/session";
import { adoptLeftEdits } from "@/modules/editor/ui/hooks/editor.hook";
import { sendLeftFiles, uploads } from "@/modules/files/ui/helpers/browser-uploads";
import { outbox } from "@/modules/offline/ui/helpers/storage";

/**
 * Sends what was left from last time, again the moment the connection returns, and on the poll
 * whatever the outbox still holds or a closed tab left, and files likewise (the reads poll themselves, app/ui/helpers/queries.ts).
 */
export function useBackgroundSync() {
  useEffect(() => {
    const retry = () => {
      void adoptLeftEdits().then(session.sync);
      void sendLeftFiles();
    };
    const tick = async () => {
      if (document.hidden) return;
      void uploads.run();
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
