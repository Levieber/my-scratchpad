import type { Note } from "@/app/ui/helpers/api";
import { NoteContextMenu, NoteMenu } from "@/modules/notes/ui/components/note-menu";
import { NoteMeta } from "@/modules/notes/ui/components/note-meta";
import { NoteOpen } from "@/modules/notes/ui/components/note-open";
import { preview } from "@/modules/notes/ui/helpers/listing";
import { PropertyValues } from "@/modules/properties/ui/components/property-values";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { CoverButton } from "@/shared/ui/components/content/clickable-card";
import { Row } from "@/shared/ui/components/content/row";
import { cn } from "@/shared/ui/helpers/utils";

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
