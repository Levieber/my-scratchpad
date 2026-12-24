import { useUnreadCause } from "@/modules/offline/ui/hooks/unread-cause.hook";
import { GUTTER, Page, WIDTH } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { ReadNotice } from "@/shared/ui/components/messages/offline-notice";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useSaid } from "@/shared/ui/hooks/said.hook";
import { useUnread } from "@/shared/ui/hooks/unread.hook";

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

function Shapes({
  shape,
  still = false,
  className,
}: {
  shape: Shape;
  /** Held where the content would be, with nothing on its way. */
  still?: boolean;
  className?: string | undefined;
}) {
  return (
    <span
      aria-hidden="true"
      data-slot="pad-skeleton"
      data-shape={shape}
      className={cn(!still && "animate-pulse motion-reduce:animate-none", WRAP[shape], className)}
    >
      {PIECES[shape].map((width) => piece(shape, width))}
    </span>
  );
}

/** The shapes alone, for where something else says that it is loading or can't be. */
export function Skeleton({ shape, className }: { shape: Shape; className?: string }) {
  return <Shapes shape={shape} still={useUnreadCause() !== null} className={className} />;
}

/**
 * In the place of what the server hasn't answered for yet: its `shape`, or the words where no shape
 * fits, said to a screen reader either way. Offline the shape holds still under a warning that this
 * was never read here: the screen's one (`Page`), or its own where there is none. What loads the
 * app's own `code` is no read of anything, so it never says offline.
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
  const read = useUnreadCause();
  // The app's own code is no read, so no cause of a read applies to it.
  const cause = code ? null : read;
  const said = useSaid(cause === "offline" ? t.common.offlineUnread : label);
  // The rail stands beside whatever screen is open, which says its own.
  // A failed read has no shape to wait for: where none fits, the notice is all there is.
  const unread =
    shape !== "rail" && (cause === "failed" || (cause === "offline" && shape !== undefined));
  const covered = useUnread(unread);
  const placed = cn(shape === "figure" ? "inline-block" : "block", className);
  if (unread)
    return (
      <span className={placed}>
        {/* A figure has no room for a card; what it stands in has one. */}
        {!covered && shape !== undefined && shape !== "figure" && <ReadNotice />}
        {shape ? (
          <Shapes shape={shape} still />
        ) : (
          // Where no shape fits (a menu's entries) a card would not: the words say it.
          <ListMessage render={<output />}>{t.shell.failedTitle}</ListMessage>
        )}
      </span>
    );
  // One element whatever it shows: a live region swapped for another would arrive filled.
  return (
    <ListMessage
      render={<output />}
      // The shapes and their words sit flush.
      className={cn(placed, shape && "p-0")}
    >
      {shape ? (
        <>
          <span className="sr-only">{said}</span>
          <Shapes shape={shape} still={cause !== null} />
        </>
      ) : (
        said
      )}
    </ListMessage>
  );
}

/**
 * What holds a utility page's place (Agents, Shared, Trash, Settings) while its code downloads: the
 * page's own frame, so nothing moves when it arrives: its header with the rail's toggle and the
 * way back (two ghost buttons) beside the title, then the rows. The page's `PageNav` is theirs.
 */
export function PageLoading() {
  return (
    <Page
      width="wide"
      header={
        <header
          data-slot="pad-page-header"
          aria-hidden="true"
          className="flex aligned-column items-center gap-2 pt-3.5 pb-2.5 max-wide:pt-2.5 max-wide:pb-2"
        >
          <span className="flex flex-none items-center gap-1">
            <span className={cn(BOX, "size-9 border-0 bg-foreground/10")} />
            <span className={cn(BOX, "size-9 border-0 bg-foreground/10")} />
          </span>
          <span
            className={cn(BAR, "h-5 w-40 max-w-full animate-pulse motion-reduce:animate-none")}
          />
        </header>
      }
    >
      <Loading shape="rows" code />
    </Page>
  );
}

/**
 * What holds the open note's place while it is fetched and nothing is on screen to keep (the page
 * was opened at its address, or from a screen that is not the notes): the note's own frame, its
 * header and its sheet, so nothing moves when it arrives. The note is the whole screen, with no
 * `Page`, so this is a `main` of its own, as the note's is.
 */
export function NoteLoading() {
  return (
    <main
      data-slot="pad-note-loading"
      className={cn("flex h-full min-h-0 min-w-0 flex-1 flex-col", GUTTER, WIDTH.wide)}
    >
      <header
        aria-hidden="true"
        className="flex aligned-column items-center gap-2 pt-3.5 pb-2.5 max-wide:pt-2.5 max-wide:pb-2"
      >
        <span className="flex flex-none items-center gap-1">
          <span className={cn(BOX, "size-9 border-0 bg-foreground/10 max-wide:hidden")} />
          <span className={cn(BOX, "size-9 border-0 bg-foreground/10")} />
        </span>
        <span className={cn(BAR, "h-5 w-56 max-w-full animate-pulse motion-reduce:animate-none")} />
      </header>
      <div className="flex min-h-0 flex-1 content-column flex-col gap-2.5 pt-1 pb-3 max-wide:pb-2.5">
        <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-5 py-3 max-wide:px-3">
            <span className={cn(BAR, "w-40")} />
          </div>
          <div className="p-5 max-wide:p-3">
            <Loading shape="lines" code />
          </div>
        </div>
      </div>
    </main>
  );
}
