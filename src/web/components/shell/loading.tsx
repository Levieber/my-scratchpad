import { ListMessage } from "@/web/components/shell/list-message";
import { useOnline } from "@/web/hooks/online.hook";
import { useSaid } from "@/web/hooks/said.hook";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

/**
 * What stands in for content not read yet, by the shape that content takes: `rows` and `cards` of a
 * list, a `table`'s flat rows, `chips`, `rail` entries, `lines` of text, or a card's `figure`.
 */
export type Shape = "rows" | "table" | "cards" | "chips" | "rail" | "lines" | "figure";

const BAR = "block h-3 rounded bg-foreground/10";
const BOX = "block rounded-lg border border-border bg-card";

const WRAP: Record<Shape, string> = {
  rows: "flex flex-col gap-2",
  table: "flex flex-col",
  cards: "grid grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] gap-3",
  chips: "flex flex-wrap gap-2",
  rail: "flex flex-col gap-3 px-2 py-1.5",
  lines: "flex flex-col gap-2.5 py-1",
  figure: "inline-block",
};

const PIECES = {
  rows: ["w-2/5", "w-3/5", "w-1/3", "w-1/2"],
  table: ["w-2/5", "w-1/4", "w-1/3", "w-1/5"],
  cards: ["w-3/5", "w-2/5", "w-1/2", "w-2/3"],
  chips: ["w-24", "w-32", "w-20"],
  rail: ["w-3/5", "w-4/5", "w-1/2"],
  lines: ["w-full", "w-11/12", "w-4/5", "w-2/5"],
  figure: ["w-16"],
} satisfies Record<Shape, string[]>;

function piece(shape: Shape, width: string) {
  if (shape === "chips") return <span key={width} className={cn(BAR, "h-7 rounded-full", width)} />;
  if (shape === "table")
    return (
      <span key={width} className="flex items-center gap-6 border-t border-border px-3 py-3.5">
        <span className={cn(BAR, width)} />
        <span className={cn(BAR, "ml-auto w-16")} />
        <span className={cn(BAR, "w-20")} />
      </span>
    );
  if (shape === "rows" || shape === "cards")
    return (
      <span key={width} className={cn(BOX, shape === "cards" ? "h-28 p-3.5" : "p-3")}>
        <span className={cn(BAR, width)} />
        <span className={cn(BAR, "mt-2.5 h-2.5 w-4/5")} />
      </span>
    );
  return <span key={width} className={cn(BAR, shape === "figure" && "h-6", width)} />;
}

function Shapes({ shape, className }: { shape: Shape; className?: string | undefined }) {
  return (
    <span
      aria-hidden="true"
      data-slot="pad-skeleton"
      data-shape={shape}
      className={cn("animate-pulse motion-reduce:animate-none", WRAP[shape], className)}
    >
      {PIECES[shape].map((width) => piece(shape, width))}
    </span>
  );
}

/**
 * The shapes alone, for where something else says that it is loading. Nothing while offline, when
 * nothing is on its way.
 */
export function Skeleton({ shape, className }: { shape: Shape; className?: string }) {
  return useOnline() ? <Shapes shape={shape} className={className} /> : null;
}

/**
 * In the place of what the server hasn't answered for yet: its `shape`, or the words where no shape
 * fits, said to a screen reader either way. Offline, it says in words that this was never read here,
 * unless what loads is the app's own `code`, which is no read of anything.
 */
export function Loading({
  shape,
  label = t.common.loading,
  code = false,
  className,
}: {
  shape?: Shape;
  /** What is loading, where the plain word wouldn't say enough. */
  label?: string;
  code?: boolean;
  className?: string;
}) {
  const online = useOnline() || code;
  const said = useSaid(online ? label : t.common.offlineUnread);
  const inWords = !shape || !online;
  // One element whatever it shows: a live region swapped for another would arrive filled.
  return (
    <ListMessage
      render={<output />}
      className={cn(
        shape === "figure" && online ? "inline-block" : "block",
        // The words sit where the shapes would, flush; the rail's keep its entries' inset.
        shape && "p-0",
        shape === "rail" && inWords && "px-2 py-1",
        className,
      )}
    >
      {inWords ? (
        said
      ) : (
        <>
          <span className="sr-only">{said}</span>
          <Shapes shape={shape} />
        </>
      )}
    </ListMessage>
  );
}
