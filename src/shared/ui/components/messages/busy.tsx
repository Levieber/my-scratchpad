import { createContext, type ReactNode, use, useMemo } from "react";

import {
  LoadingBadge,
  LoadingBar,
  LoadingSeam,
  type Phase,
  useLoadingPhase,
} from "@/shared/ui/components/messages/loading-bar";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * The state of a wait over content that stays on screen, as parts to compose. `BusyScope` holds
 * whether it waits and the phase of its bar (which passes through `done`, so the bar finishes and
 * fades however fast the answer came); the parts take what they need from it:
 *
 * - `BusyBar`: the thin bar along the top of the box it is placed in.
 * - `BusySeam`: that bar on the line under a header, for a page's chrome.
 * - `BusyBadge`: the `Loading…` badge over the content.
 * - `BusyDim`: the content, dimmed while it waits.
 *
 * `Busy` is all of them around one screen. A place with less takes fewer parts: stale notes in a
 * page have their bar in the page's seam, so they use the badge and the dim only. Each part is
 * always there and takes no room, so going busy or idle moves nothing. Mark the box `aria-busy`
 * with `busyAttrs`.
 */
type BusyState = { busy: boolean; phase: Phase };
const BusyContext = createContext<BusyState>({ busy: false, phase: "idle" });

export function BusyScope({ busy, children }: { busy: boolean; children: ReactNode }) {
  const phase = useLoadingPhase(busy);
  const state = useMemo(() => ({ busy, phase }), [busy, phase]);
  return <BusyContext value={state}>{children}</BusyContext>;
}

/** `aria-busy` and the mark `BUSY_DIM` dims by, for a box that is its own dimmed content. */
export function busyAttrs(busy: boolean) {
  return { "aria-busy": busy, "data-busy": busy || undefined };
}

/** What dims a box marked with `busyAttrs`. Text keeps 3:1 against its background. */
export const BUSY_DIM = "transition-opacity data-busy:opacity-75";

export function BusyBar({ className }: { className?: string }) {
  return <LoadingBar phase={use(BusyContext).phase} className={cn("top-0", className)} />;
}

export function BusySeam() {
  return <LoadingSeam phase={use(BusyContext).phase} />;
}

export function BusyBadge({ className }: { className?: string }) {
  return <LoadingBadge phase={use(BusyContext).phase} className={cn("top-3", className)} />;
}

export function BusyDim({
  className,
  children,
}: {
  className?: string | undefined;
  children: ReactNode;
}) {
  const { busy } = use(BusyContext);
  return (
    <div data-busy={busy || undefined} className={cn(BUSY_DIM, className)}>
      {children}
    </div>
  );
}

/**
 * A screen kept while it waits: dimmed, with the bar along its top and the badge over it.
 * `dim`, `badge` and `bar` turn off a part that doesn't fit; `className` sizes the wrapper, which
 * fills its parent by default. For less, compose the parts. For a wait with nothing to keep on
 * screen use `Loading`.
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
  return (
    <BusyScope busy={busy}>
      <div
        data-slot="pad-busy"
        {...busyAttrs(busy)}
        className={cn("relative flex h-full min-h-0 min-w-0 flex-1", className)}
      >
        {bar && <BusyBar className="z-20" />}
        {badge && <BusyBadge className="z-20" />}
        <BusyDim
          className={cn("flex h-full min-h-0 min-w-0 flex-1", !dim && "data-busy:opacity-100")}
        >
          {children}
        </BusyDim>
      </div>
    </BusyScope>
  );
}
