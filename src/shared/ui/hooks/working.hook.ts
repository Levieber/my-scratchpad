import { useEffect } from "react";

import { working } from "@/shared/ui/helpers/working";

/** Counts a control in while it waits on the server, which `ActionStatus` then says once. */
export function useWorking(waiting: boolean) {
  useEffect(() => {
    if (!waiting) return () => {};
    working.set(working.get() + 1);
    return () => working.set(working.get() - 1);
  }, [waiting]);
}
