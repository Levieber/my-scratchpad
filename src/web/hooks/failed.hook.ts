import { useOnline } from "@/web/hooks/online.hook";
import { useStore } from "@/web/hooks/store.hook";
import { failedReads } from "@/web/lib/failed-reads";

/** Whether a read has failed with the server reachable: offline says its own, once. */
export function useFailed() {
  const online = useOnline();
  return useStore(failedReads) > 0 && online;
}
