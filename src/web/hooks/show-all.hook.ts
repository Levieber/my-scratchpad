import { useState } from "react";

/**
 * The first `limit` of `items`, until asked for all of them: what a list too long for its place
 * shows, with `ShowAll` (shell/show-all.tsx) to ask. Forgotten on leaving the screen, since
 * every one of them is a search away.
 */
export function useShowAll<T>(items: readonly T[], limit: number) {
  const [open, onOpenChange] = useState(false);
  return {
    shown: open ? items : items.slice(0, limit),
    /** Whether there is more to show, or to put away. */
    cut: items.length > limit,
    toggle: { open, onOpenChange },
  };
}
