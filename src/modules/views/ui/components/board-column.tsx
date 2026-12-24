import { type ReactNode, useState } from "react";

import type { Note } from "@/app/ui/helpers/api";
import type { GroupBy } from "@/modules/views/domain/layouts";
import { BoardCard, DRAGGED } from "@/modules/views/ui/components/board-card";
import { type Column, isGrouping } from "@/modules/views/ui/helpers/board";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * One column of a board, or of one of its rows: its `cards` between what goes above and below
 * them, and somewhere to drop a card dragged from another column.
 */
export function BoardColumn({
  column: c,
  cards,
  groupBy,
  targets,
  currentId,
  noteOf,
  onMove,
  scrolls = false,
  above,
  below,
}: {
  column: Column;
  cards: readonly Note[];
  groupBy: GroupBy;
  /** Where its notes can be moved to; none when the board's columns can't be changed from here. */
  targets: readonly Column[];
  currentId: string | undefined;
  /** The note dragged here, by id, and the column it came from. */
  noteOf: (id: string) => { note: Note; from: Column } | undefined;
  onMove: (note: Note, to: Column) => void;
  /** Its cards scroll between what is above and below them, no taller than the board. */
  scrolls?: boolean;
  above?: ReactNode;
  below?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    // Dragging is the pointer's shortcut; keyboard and touch use each card's "Move to" menu, so
    // the column needs no handler of its own for them.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      aria-label={c.label}
      className={cn(
        "flex min-w-0 flex-col rounded-lg border border-transparent bg-muted p-2.5",
        over && "border-primary",
      )}
      onDragOver={(e) => {
        if (!targets.length || !e.dataTransfer.types.includes(DRAGGED)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dragged = noteOf(e.dataTransfer.getData(DRAGGED));
        if (dragged && dragged.from.key !== c.key) onMove(dragged.note, c);
      }}
    >
      {above}
      <ul
        data-slot="pad-board-cards"
        // Told from the board's own ("board"), whatever the column's tag.
        data-keep-scroll={scrolls ? `column ${c.key}` : undefined}
        className={cn(
          "flex flex-col gap-2",
          // As wide as the column: its scrollbar is at the column's edge.
          scrolls && "relative -mx-2.5 min-h-0 overflow-y-auto px-2.5",
        )}
      >
        {cards.map((n) => (
          <BoardCard
            key={n.id}
            note={n}
            current={currentId === n.id}
            columns={targets}
            column={c}
            tags={n.tags.filter((t) => !isGrouping(groupBy, t))}
            onMove={onMove}
          />
        ))}
      </ul>
      {below}
    </section>
  );
}
