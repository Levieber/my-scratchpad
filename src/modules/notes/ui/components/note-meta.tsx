import { Link2Icon, PinIcon } from "lucide-react";

import type { Note } from "@/app/ui/helpers/api";
import { isAgent } from "@/modules/activity/domain/activity";
import { ParentPage } from "@/modules/notes/ui/components/parent-page";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { usePinOf } from "@/modules/notes/ui/hooks/pins.hook";
import { usePropertyContext } from "@/modules/properties/ui/components/property-context";
import { useShareOf } from "@/modules/sharing/ui/hooks/shares.hook";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { withoutShown } from "@/modules/views/ui/helpers/view-properties";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/** Compact checklist bar and `done/total` count, shared by note rows and Space cards. */
export function ProgressMeter({ done, total }: { done: number; total: number }) {
  return (
    <span className="inline-flex items-center tabular-nums">
      <progress
        // Drawn rather than native: Chromium drops the native bar, and with it accent-color,
        // once an element has a border style, which preflight gives all.
        className="mr-1.5 h-1.5 w-12 appearance-none overflow-hidden rounded-full bg-border align-middle [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:bg-primary"
        value={done}
        max={total}
        aria-hidden="true"
      />
      {done}/{total}
    </span>
  );
}

export const hasProgress = (n: Note) => n.progress.total > 0;

/** A note's checklist, as a bar and done/total; nothing when it has no tasks. */
export function Progress({ note: n }: { note: Note }) {
  if (!hasProgress(n)) return null;
  return <ProgressMeter done={n.progress.done} total={n.progress.total} />;
}

/**
 * Pinned and shared by link, as icons: among your own notes only, since a visitor can't know
 * either (and asking would be refused).
 */
export function NoteMarks(props: { note: Note; inPinned: boolean }) {
  return useLayoutSettings().editable ? <OwnMarks {...props} /> : null;
}

function OwnMarks({ note: n, inPinned }: { note: Note; inPinned: boolean }) {
  const pinned = usePinOf()(n.id).pinned && !inPinned;
  const shared = useShareOf()(n.id) !== undefined;
  return (
    <>
      {pinned && <PinIcon className="mr-1 inline size-3 align-[-1px]" aria-label={t.home.pinned} />}
      {shared && (
        <Link2Icon className="mr-1 inline size-3 align-[-1px]" aria-label={t.notes.sharedByLink} />
      )}
    </>
  );
}

/**
 * The line under a note's title: the page it is under, progress, marks (among your own notes),
 * when, author (when known) and tags.
 */
export function NoteMeta({
  note: n,
  inPinned,
  tags: given,
  className,
}: {
  note: Note;
  /** The tags to show, when the layout says some already (a board's column). */
  tags?: readonly string[];
  /** Listed under Pinned, which says so already. */
  inPinned: boolean;
  className?: string;
}) {
  const progress = hasProgress(n);
  const tags = withoutShown(given ?? n.tags, usePropertyContext().shown);
  return (
    <span className={cn("block text-xs text-muted-foreground", className)}>
      <ParentPage note={n} suffix=" · " />
      {progress && (
        <>
          <Progress note={n} /> ·{" "}
        </>
      )}
      <NoteMarks note={n} inPinned={inPinned} />
      {/* One unit: "just / now" split over two lines reads as two facts. */}
      <span className="whitespace-nowrap">{ago(n.updated_at)}</span>
      <AuthorBadge note={n} className="ml-1.5" />
      {tags.length > 0 && <span> · #{tags.join(" #")}</span>}
    </span>
  );
}

/** Whether an agent wrote the note, rather than a person or the server (a starter note). */
export const byAgent = (n: Note) => Boolean(n.author) && isAgent(n.author);

/** The agent who wrote a note, as its badge; nothing for a person's. */
export function AuthorBadge({
  note: n,
  className,
}: {
  note: Note;
  className?: string | undefined;
}) {
  return byAgent(n) ? (
    <MetaBadge variant="secondary" className={className}>
      {n.author}
    </MetaBadge>
  ) : null;
}
