import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { MoveTo } from "@/web/components/notes/move-to";
import { NoteContextMenu, NoteMenu } from "@/web/components/notes/note-menu";
import { NoteMeta } from "@/web/components/notes/note-meta";
import { NoteOpen } from "@/web/components/notes/note-open";
import { PropertyValues } from "@/web/components/notes/property-values";
import { ClickableCard, CoverButton } from "@/web/components/shell/clickable-card";
import type { Note } from "@/web/lib/api";
import type { Column } from "@/web/lib/board";
import { cn } from "@/web/lib/utils";

/** The type a dragged card carries, so a column takes only cards. */
export const DRAGGED = "application/x-pad-note";

/**
 * One note on a board: its title (opens it), its details and, among your own, its menu. With
 * somewhere to move it, it can be dragged to a column, or moved with the menu's "Move to" submenu,
 * which a keyboard and a finger can use too.
 */
export function BoardCard({
  note: n,
  current,
  columns,
  column,
  tags,
  onMove,
}: {
  note: Note;
  current: boolean;
  /** Where it can be moved to; none when the board's columns can't be changed from here. */
  columns: readonly Column[];
  column: Column;
  /** Its tags, but those its column already says. */
  tags: readonly string[];
  onMove: (note: Note, to: Column) => void;
}) {
  const { editable } = useLayoutSettings();
  const movable = columns.length > 0;
  const moveTo = movable ? (
    <MoveTo note={n} column={column} columns={columns} onMove={onMove} />
  ) : undefined;
  const content = (
    <>
      <div className="flex items-start gap-1">
        {/* Covering the card, a drag from anywhere moves it too. */}
        <CoverButton
          render={<NoteOpen note={n} />}
          draggable={movable}
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAGGED, n.id);
            e.dataTransfer.effectAllowed = "move";
          }}
          className={cn("text-sm", movable && "cursor-grab active:cursor-grabbing")}
          aria-current={current}
        >
          <span className="line-clamp-3">{n.title}</span>
        </CoverButton>
        {editable && (
          <NoteMenu note={n} className="relative z-10 -mt-1.5 -mr-1.5">
            {moveTo}
          </NoteMenu>
        )}
      </div>
      <NoteMeta note={n} inPinned={false} tags={tags} className="mt-1" />
      <PropertyValues note={n} className="mt-1" />
    </>
  );
  return editable ? (
    <NoteContextMenu
      note={n}
      extra={moveTo}
      render={<ClickableCard render={<li />} current={current} className="p-2.5" />}
    >
      {content}
    </NoteContextMenu>
  ) : (
    <ClickableCard render={<li />} current={current} className="p-2.5">
      {content}
    </ClickableCard>
  );
}
