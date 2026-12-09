import { Link2Icon, PinIcon } from "lucide-react";

import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ParentPage } from "@/web/components/notes/parent-page";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import { usePinOf } from "@/web/hooks/pins.hook";
import { useShareOf } from "@/web/hooks/shares.hook";
import type { Note } from "@/web/lib/api";
import { ago } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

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

/** A note's checklist, as a bar and done/total; nothing when it has no tasks or is a reference. */
export function Progress({ note: n }: { note: Note }) {
  if (n.kind !== "note" || n.progress.total === 0) return null;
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
      {pinned && <PinIcon className="mr-1 inline size-3 align-[-1px]" aria-label="Pinned" />}
      {shared && (
        <Link2Icon className="mr-1 inline size-3 align-[-1px]" aria-label="Shared by link" />
      )}
    </>
  );
}

/**
 * The line under a note's title: the page it is under, progress, marks (among your own notes),
 * when, kind, author (when known) and tags.
 */
export function NoteMeta({
  note: n,
  inPinned,
  kind,
  tags = n.tags,
  className,
}: {
  note: Note;
  /** The tags to show, when the layout says some already (a board's column). */
  tags?: readonly string[];
  /** Listed under Pinned, which says so already. */
  inPinned: boolean;
  /** The kind filter in force, so it isn't repeated on every note. */
  kind: string;
  className?: string;
}) {
  const progress = n.kind === "note" && n.progress.total > 0;
  return (
    <span className={cn("block text-xs text-muted-foreground", className)}>
      <ParentPage note={n} suffix=" · " />
      {progress && (
        <>
          <Progress note={n} /> ·{" "}
        </>
      )}
      <NoteMarks note={n} inPinned={inPinned} />
      {ago(n.updated_at)}
      <NoteBadges note={n} kind={kind} className="ml-1.5" />
      {tags.length > 0 && <span> · #{tags.join(" #")}</span>}
    </span>
  );
}

/**
 * What a note's meta says in badges: a reference (unless the kind filter already says so), and
 * the agent who wrote it.
 */
export function NoteBadges({
  note: n,
  kind,
  className,
}: {
  note: Note;
  /** The kind filter in force. */
  kind: string;
  className?: string;
}) {
  return (
    <>
      {n.kind === "reference" && kind !== "reference" && (
        <MetaBadge variant="outline" className={className}>
          reference
        </MetaBadge>
      )}
      <AuthorBadge note={n} className={className} />
    </>
  );
}

/** Whether an agent wrote the note, rather than a person. */
export const byAgent = (n: Note) => Boolean(n.author) && n.author !== "human";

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
