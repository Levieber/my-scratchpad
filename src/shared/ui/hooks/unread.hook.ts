import { createContext, use, useLayoutEffect } from "react";

import type { Store } from "@/shared/ui/helpers/store";

/** How much of a screen is waiting on a read it can't make; `Page` warns once while any is. */
export const Unread = createContext<Store<number> | null>(null);

/**
 * Counts this part among them while `active`. True where a screen gives the warning, so the part
 * only holds its place; false where it has to give its own.
 */
export function useUnread(active: boolean) {
  const count = use(Unread);
  useLayoutEffect(() => {
    if (!active || !count) return undefined;
    count.set(count.get() + 1);
    return () => count.set(count.get() - 1);
  }, [active, count]);
  return count !== null;
}
