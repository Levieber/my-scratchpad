import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { NoteMenu } from "@/web/components/notes/note-menu";
import { NoteMeta } from "@/web/components/notes/note-meta";
import { NoteOpen } from "@/web/components/notes/note-open";
import { Row } from "@/web/components/shell/row";
import type { Note } from "@/web/lib/api";
import { preview } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

/** One note in the list: the note itself (opens it) and, among your own, its menu. */
export function NoteRow({
  note: n,
  inPinned,
  current,
  kind,
}: {
  note: Note;
  /** Listed under Pinned, which says so already. */
  inPinned: boolean;
  /** The note open in the editor. */
  current: boolean;
  /** The kind filter in force, so it isn't repeated on every row. */
  kind: string;
}) {
  const { editable, roomy } = useLayoutSettings();
  const p = preview(n);
  // A pinned note shows as much as any other (its preview, its meta line): pinned is where it is
  // listed, not a smaller kind of note.
  return (
    // The row is the card, holding the note (a button) and its menu trigger at the right edge:
    // one button can't hold another.
    <Row render={<li />} current={current} className="flex items-start">
      {/* A real button (or link), so the list works from the keyboard and screen readers. */}
      <NoteOpen
        note={n}
        className="block min-w-0 flex-1 rounded-lg p-2.5 text-left focus-ring-inset"
        aria-current={current}
      >
        <span className="line-clamp-2 font-semibold wrap-anywhere">{n.title}</span>
        {p && (
          <span
            className={cn(
              "line-clamp-2 text-caption text-muted-foreground wrap-anywhere",
              roomy && "line-clamp-3",
            )}
          >
            {p}
          </span>
        )}
        <NoteMeta note={n} inPinned={inPinned} kind={kind} className="mt-0.5" />
      </NoteOpen>
      {editable && (
        <NoteMenu note={n} className="mt-1 mr-0.5 desktop-mouse:mt-2 desktop-mouse:mr-1.5" />
      )}
    </Row>
  );
}
