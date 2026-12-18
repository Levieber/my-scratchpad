import type { ReactNode } from "react";

import { LoadingBadge, LoadingBar, useLoadingPhase } from "@/web/components/shell/loading-bar";
import { cn } from "@/web/lib/utils";

/**
 * Marks what is on screen as waiting for an answer, without taking it away: dimmed, a thin bar
 * along its top and a `Loading…` badge (both wait a moment or sweep through, so an answer that
 * comes at once is only a soft sweep). The wrapper is always there, so going busy or idle moves
 * nothing; it says `aria-busy` to a screen reader. For a wait with nothing to keep on screen use
 * `Loading`; for notes awaiting a new answer `NoteLayout` already does this.
 *
 * `dim` and `badge` turn off the parts that don't fit (a wait over a small control wants only the
 * bar); `className` sizes the wrapper (it fills its parent by default).
 */
export function Busy({
  busy,
  dim = true,
  badge = true,
  bar = true,
  className,
  children,
}: {
  busy: boolean;
  dim?: boolean;
  badge?: boolean;
  bar?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const phase = useLoadingPhase(busy);
  return (
    <div
      data-slot="pad-busy"
      aria-busy={busy}
      className={cn("relative flex h-full min-h-0 min-w-0 flex-1", className)}
    >
      {bar && <LoadingBar phase={phase} className="top-0 z-20" />}
      {badge && <LoadingBadge phase={phase} className="top-3 z-20" />}
      <div
        className={cn(
          "flex h-full min-h-0 min-w-0 flex-1 transition-opacity",
          busy && dim && "opacity-75",
        )}
      >
        {children}
      </div>
    </div>
  );
}
