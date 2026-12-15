import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { NoteContextMenu, NoteMenu } from "@/web/components/notes/note-menu";
import { NoteMeta } from "@/web/components/notes/note-meta";
import { NoteOpen } from "@/web/components/notes/note-open";
import { PropertyValues } from "@/web/components/notes/property-values";
import { CoverButton } from "@/web/components/shell/clickable-card";
import { Row } from "@/web/components/shell/row";
import type { Note } from "@/web/lib/api";
import { preview } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

/** One note in the list: the note itself (opens it) and, among your own, its menu. */
export function NoteRow({
  note: n,
  inPinned,
  current,
  menu,
  tags,
}: {
  note: Note;
  /** Listed under Pinned, which says so already. */
  inPinned: boolean;
  /** The note open in the editor. */
  current: boolean;
  /** Entries of the layout showing it in its menu (Sections' "Move to"). */
  menu?: React.ReactNode;
  /** Its tags, but those its group already says (Sections). */
  tags?: readonly string[];
}) {
  const { editable, roomy } = useLayoutSettings();
  const p = preview(n);
  // A pinned note shows as much as any other (its preview, its meta line): pinned is where it is
  // listed, not a smaller kind of note.
  const content = (
    <>
      <div className="min-w-0 flex-1 p-2.5">
        {/* A real button (or link), so the list works from the keyboard and screen readers. */}
        <CoverButton render={<NoteOpen note={n} />} className="block w-full" aria-current={current}>
          <span className="line-clamp-2">{n.title}</span>
        </CoverButton>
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
        <NoteMeta note={n} inPinned={inPinned} {...(tags && { tags })} className="mt-0.5" />
        <PropertyValues note={n} className="mt-0.5" />
      </div>
      {editable && (
        <NoteMenu
          note={n}
          className="relative z-10 mt-1 mr-0.5 desktop-mouse:mt-2 desktop-mouse:mr-1.5"
        >
          {menu}
        </NoteMenu>
      )}
    </>
  );
  // The row holds the note's title (a button covering the row, so a click anywhere opens it),
  // what else opens on its own (the page it is under) and its menu: one button can't hold
  // another.
  return editable ? (
    <NoteContextMenu
      note={n}
      extra={menu}
      render={<Row render={<li />} current={current} className="relative flex items-start" />}
    >
      {content}
    </NoteContextMenu>
  ) : (
    <Row render={<li />} current={current} className="relative flex items-start">
      {content}
    </Row>
  );
}
