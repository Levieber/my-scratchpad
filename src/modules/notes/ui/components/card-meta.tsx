import type { Note } from "@/app/ui/helpers/api";
import {
  AuthorBadge,
  hasProgress,
  NoteMarks,
  Progress,
} from "@/modules/notes/ui/components/note-meta";
import { ParentPage } from "@/modules/notes/ui/components/parent-page";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { usePropertyContext } from "@/modules/properties/ui/components/property-context";
import { PropertyValues } from "@/modules/properties/ui/components/property-values";
import { withoutShown } from "@/modules/views/ui/helpers/view-properties";

// A card's strip shows this many tags; the rest are counted, so it stays one line.
const TAGS = 2;

/**
 * What a grid card says under its preview, anchored to its bottom so a row of cards lines up
 * however long their titles: at most two lines. An optional strip (checklist progress, up to two
 * tags and how many more), then, past a hairline, a fixed bar: the page it is under and an agent's
 * badge on the left, its pin and share marks and when it changed on the right.
 */
export function CardMeta({ note: n, inPinned }: { note: Note; inPinned: boolean }) {
  const progress = hasProgress(n);
  const tags = withoutShown(n.tags, usePropertyContext().shown);
  const shown = tags.slice(0, TAGS);
  const more = tags.length - shown.length;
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
      <PropertyValues note={n} />
      <span className="flex min-w-0 items-center gap-1.5 border-t border-border pt-1.5">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
          <ParentPage note={n} />
          <AuthorBadge note={n} />
        </span>
        <span className="flex-none whitespace-nowrap">
          <NoteMarks note={n} inPinned={inPinned} />
          {ago(n.updated_at)}
        </span>
      </span>
    </div>
  );
}
