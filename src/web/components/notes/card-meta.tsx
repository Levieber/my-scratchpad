import { NoteMarks, Progress } from "@/web/components/notes/note-meta";
import { ParentPage } from "@/web/components/notes/parent-page";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import type { Note } from "@/web/lib/api";
import { ago } from "@/web/lib/listing";

// A card's strip shows this many tags; the rest are counted, so it stays one line.
const TAGS = 2;

/**
 * What a grid card says under its preview, anchored to its bottom so a row of cards lines up
 * however long their titles: at most two lines. An optional strip (checklist progress, up to two
 * tags and how many more), then, past a hairline, a fixed bar: the page it is under and an agent's
 * or reference badge on the left, its pin and share marks and when it changed on the right.
 */
export function CardMeta({
  note: n,
  inPinned,
  kind,
}: {
  note: Note;
  inPinned: boolean;
  /** The kind filter in force, so it isn't repeated on every card. */
  kind: string;
}) {
  const progress = n.kind === "note" && n.progress.total > 0;
  const shown = n.tags.slice(0, TAGS);
  const more = n.tags.length - shown.length;
  return (
    <div
      data-card-meta
      className="mt-auto flex flex-col gap-1.5 pt-2 text-xs text-muted-foreground"
    >
      {(progress || shown.length > 0) && (
        <span className="truncate">
          {progress && <Progress note={n} />}
          {progress && shown.length > 0 && " · "}
          {shown.length > 0 && `#${shown.join(" #")}`}
          {more > 0 && ` +${more}`}
        </span>
      )}
      <span className="flex min-w-0 items-center gap-1.5 border-t border-border pt-1.5">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
          <ParentPage note={n} />
          {n.kind === "reference" && kind !== "reference" && (
            <MetaBadge variant="outline">reference</MetaBadge>
          )}
          {n.author && n.author !== "human" && (
            <MetaBadge variant="secondary">{n.author}</MetaBadge>
          )}
        </span>
        <span className="flex-none whitespace-nowrap">
          <NoteMarks note={n} inPinned={inPinned} />
          {ago(n.updated_at)}
        </span>
      </span>
    </div>
  );
}
