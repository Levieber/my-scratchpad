import { useState } from "react";

import type { GroupBy, GroupRules } from "@/shared/layouts";
import { BoardCard, DRAGGED } from "@/web/components/notes/board-card";
import { GroupHeading, GroupMore } from "@/web/components/notes/group-parts";
import type { Note } from "@/web/lib/api";
import { type Column, isGrouping } from "@/web/lib/board";
import { latestOf } from "@/web/lib/groups";
import { cn } from "@/web/lib/utils";

/**
 * One column of a board: its heading (against its limit), its cards (only the latest, with "All
 * N in …", when it keeps a few), and somewhere to drop a card dragged from another column.
 */
export function BoardColumn({
  column: c,
  rules,
  groupBy,
  targets,
  currentId,
  noteOf,
  onMove,
  space,
}: {
  column: Column;
  rules: GroupRules;
  groupBy: GroupBy;
  /** Where its notes can be moved to; none when the board's columns can't be changed from here. */
  targets: readonly Column[];
  currentId: string | undefined;
  /** The note dragged here, by id, and the column it came from. */
  noteOf: (id: string) => { note: Note; from: Column } | undefined;
  onMove: (note: Note, to: Column) => void;
  /** The lane's Space (`none` for no Space), when the board lays a row per Space. */
  space?: string | undefined;
}) {
  const [over, setOver] = useState(false);
  const { notes, more } = latestOf(c, rules);
  return (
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
      <GroupHeading column={c} rules={rules} className="mb-2" />
      <ul className="flex flex-col gap-2">
        {notes.map((n) => (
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
      {more > 0 && (
        <div className="mt-2">
          <GroupMore column={c} groupBy={groupBy} more={more} space={space} />
        </div>
      )}
    </section>
  );
}
