import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { failedReads } from "@/shared/ui/helpers/failed-reads";
import { useStore } from "@/shared/ui/hooks/store.hook";

/**
 * Why what the screen asks can't be had: no connection (it says so once, in the footer too), or a
 * server that doesn't answer. Null when nothing is wrong.
 */
export function useUnreadCause() {
  const online = useOnline();
  const failed = useStore(failedReads);
  return !online ? "offline" : failed ? "failed" : null;
}
