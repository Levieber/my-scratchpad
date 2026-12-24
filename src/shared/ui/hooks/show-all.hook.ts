import { useState } from "react";

import { useWide } from "@/shared/ui/hooks/wide.hook";

/**
 * A few of `items`, fewer on a phone, until asked for all of them: what a list too long for its
 * place shows, with `ShowAll` (shared/ui/components/content/show-all.tsx) to ask. Forgotten on leaving the screen, since
 * every one of them is a search away.
 */
export function useShowAll<T>(items: readonly T[]) {
  const limit = useWide() ? 8 : 4;
  const [open, onOpenChange] = useState(false);
  return {
    shown: open ? items : items.slice(0, limit),
    /** Whether there is more to show, or to put away. */
    cut: items.length > limit,
    toggle: { open, onOpenChange },
  };
}
