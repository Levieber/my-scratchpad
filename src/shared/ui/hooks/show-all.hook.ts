import { useState } from "react";

import { useWide } from "@/shared/ui/hooks/wide.hook";

/**
 * A few of `items`, fewer on a phone, until asked for all of them: what a list too long for its
 * place shows (or `most` of them, where the list is what the screen is for), with `ShowAll` (shared/ui/components/content/show-all.tsx) to ask. Forgotten on leaving the screen, since
 * every one of them is a search away.
 */
export function useShowAll<T>(items: readonly T[], most?: number) {
  const few = useWide() ? 8 : 4;
  const limit = most ?? few;
  const [open, onOpenChange] = useState(false);
  return {
    shown: open ? items : items.slice(0, limit),
    /** Whether there is more to show, or to put away. */
    cut: items.length > limit,
    toggle: { open, onOpenChange },
  };
}
