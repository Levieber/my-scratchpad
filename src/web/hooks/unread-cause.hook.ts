import { useOnline } from "@/web/hooks/online.hook";
import { useStore } from "@/web/hooks/store.hook";
import { failedReads } from "@/web/lib/failed-reads";

/**
 * Why what the screen asks can't be had: no connection (it says so once, in the footer too), or a
 * server that doesn't answer. Null when nothing is wrong.
 */
export function useUnreadCause() {
  const online = useOnline();
  const failed = useStore(failedReads);
  return !online ? "offline" : failed ? "failed" : null;
}
