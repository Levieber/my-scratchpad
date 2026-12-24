import { Loader2Icon } from "lucide-react";
import { createContext, use, useCallback, useEffect, useState } from "react";

import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/** Where a wait is: none, on its way, or just answered (the bar finishing). */
export type Phase = "idle" | "loading" | "done";

/**
 * A wait's phase from whether it is on. It passes through `done` however fast the answer came, so
 * the bar always finishes its sweep and fades instead of blinking away.
 */
export function useLoadingPhase(active: boolean): Phase {
  const [phase, setPhase] = useState<Phase>("idle");
  // Adjusted while rendering, not in an effect: no frame is drawn between the answer and `done`.
  if (active && phase !== "loading") setPhase("loading");
  else if (!active && phase === "loading") setPhase("done");
  useEffect(() => {
    if (phase !== "done") return undefined;
    const gone = setTimeout(() => setPhase("idle"), 600);
    return () => clearTimeout(gone);
  }, [phase]);
  return phase;
}

// The bar creeps toward the end while it waits, runs out the rest when answered, then fades:
// the width and the fade are transitions of the phase, so none of it needs a timer.
const BAR: Record<Phase, string> = {
  idle: "w-0 opacity-0",
  loading:
    "w-[85%] opacity-100 transition-[width] duration-3000 ease-out motion-reduce:w-full motion-reduce:opacity-60 motion-reduce:transition-none",
  done: "w-full opacity-0 transition-[width,opacity] duration-200 ease-out [transition-delay:0ms,200ms] motion-reduce:transition-none",
};

/**
 * A thin bar along the top of what it is placed in, which takes no room: the box it sits in sets
 * where. Said by what it marks (`aria-busy`), so it is hidden from a screen reader.
 */
export function LoadingBar({ phase, className }: { phase: Phase; className?: string }) {
  return (
    <span
      data-slot="pad-stale-bar"
      data-phase={phase}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-x-0 block h-0.5", className)}
    >
      <span className={cn("block h-full bg-primary", BAR[phase])} />
    </span>
  );
}

/**
 * Where a bar sits between a header and its body: a box of no height, with the bar on the line
 * the header ends with. Over no content, and taking no room.
 */
export function LoadingSeam({ phase }: { phase: Phase }) {
  return (
    <div aria-hidden="true" className="relative z-10 h-0 flex-none">
      <LoadingBar phase={phase} className="-top-px" />
    </div>
  );
}

/**
 * The words for a wait over what is dimmed. There only while a wait is (so its words are on no
 * screen otherwise); it waits a moment to show, so an answer that comes at once is only the bar,
 * and fades out as the answer arrives. It never takes a click from the notes under it.
 */
export function LoadingBadge({ phase, className }: { phase: Phase; className?: string }) {
  if (phase === "idle") return null;
  return (
    <span
      data-slot="pad-stale-label"
      data-phase={phase}
      className={cn(
        "pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-foreground shadow-sm",
        phase === "loading"
          ? "animate-in fill-mode-backwards delay-200 duration-200 fade-in motion-reduce:animate-none"
          : "opacity-0 transition-opacity duration-200",
        className,
      )}
    >
      <Loader2Icon className="size-3 animate-spin motion-reduce:animate-none" />
      {t.common.loading}
    </span>
  );
}

/**
 * What a `Page` offers a part of its body that waits: to show its bar under the header, not over
 * the content. `null` where nothing does (a view embedded in a note waits within its own box).
 */
export const PageBusy = createContext<((busy: boolean) => void) | null>(null);

/** A page's count of its parts that wait, and what they report to. */
export function usePageBusyCounter() {
  const [count, setCount] = useState(0);
  const report = useCallback((busy: boolean) => setCount((c) => c + (busy ? 1 : -1)), []);
  return { busy: count > 0, report };
}

/** Reports `busy` to the page around, if one takes it; says whether one does. */
export function usePageBusy(busy: boolean): boolean {
  const report = use(PageBusy);
  useEffect(() => {
    if (busy) report?.(true);
    return () => {
      if (busy) report?.(false);
    };
  }, [busy, report]);
  return report !== null;
}
