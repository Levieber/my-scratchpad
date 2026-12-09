import { useState } from "react";

import { BoardCard, DRAGGED } from "@/web/components/notes/board-card";
import { GroupByPicker } from "@/web/components/notes/group-by";
import { useLayoutOption, useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { SectionLabel } from "@/web/components/shell/section-label";
import type { Listed } from "@/web/hooks/listed.hook";
import type { Note } from "@/web/lib/api";
import {
  type Column,
  columnOf,
  columnsOf,
  isGrouping,
  movable,
  movedTags,
  readGroupBy,
} from "@/web/lib/board";
import { retag } from "@/web/lib/retag";
import { session } from "@/web/lib/session";
import { outbox } from "@/web/lib/storage";
import { cn } from "@/web/lib/utils";

/**
 * The notes in columns by tag (`options.groupBy`, status:todo / doing / later / done by default). Moving
 * a note changes its tags through the outbox, so it works offline and shows in its history. On a
 * phone the columns stack, and inside a note they wrap. Where the notes aren't yours to change (a
 * shared note's page), the columns that hold notes are only shown: no picker, no drag, no "Move
 * to".
 */
export function NoteBoard({ listed }: { listed: Listed }) {
  const { top, rest, currentId, kind } = listed;
  const { editable, compact, columnsInToolbar } = useLayoutSettings();
  const [groupBy, setGroupBy] = useLayoutOption("groupBy", readGroupBy);
  // An empty column is somewhere to move a note to; where nothing moves, it says nothing.
  const columns = columnsOf([...top, ...rest], groupBy).filter(
    (c) => editable || c.notes.length > 0,
  );
  const targets = editable && movable(groupBy) ? columns : [];
  const [over, setOver] = useState<string | null>(null);
  const [said, setSaid] = useState("");

  const move = (note: Note, to: Column) => {
    retag(session, outbox, note, movedTags(note.tags, groupBy, to));
    setSaid(`Moved “${note.title}” to ${to.label}`);
  };

  return (
    <>
      {editable && !columnsInToolbar && (
        <div className="mb-2 flex items-center gap-2">
          <GroupByPicker value={groupBy} onChange={setGroupBy} />
        </div>
      )}
      <output className="sr-only">{said}</output>
      <div
        className={cn(
          compact
            ? // Inside a note, which can't scroll sideways without hiding a column: they wrap.
              "grid grid-cols-[repeat(auto-fill,minmax(min(13rem,100%),1fr))] gap-3"
            : // Narrow enough that a status board's five fit a laptop beside the rail; more scroll.
              "flex flex-col gap-3 wide:grid wide:auto-cols-[minmax(11rem,1fr)] wide:grid-flow-col wide:overflow-x-auto wide:pb-2",
        )}
      >
        {columns.map((c) => (
          <section
            key={c.key}
            aria-label={c.label}
            className={cn(
              "flex min-w-0 flex-col rounded-lg border border-transparent bg-muted p-2.5",
              over === c.key && "border-primary",
            )}
            onDragOver={(e) => {
              if (!targets.length || !e.dataTransfer.types.includes(DRAGGED)) return;
              e.preventDefault();
              setOver(c.key);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const id = e.dataTransfer.getData(DRAGGED);
              const note = columnOf(columns, id)?.notes.find((n) => n.id === id);
              if (note && columnOf(columns, id) !== c) move(note, c);
            }}
          >
            <SectionLabel className="mx-1 mb-2 flex items-baseline justify-between gap-1.5">
              <span className="min-w-0 wrap-anywhere">{c.label}</span>
              <span className="font-normal tabular-nums">{c.notes.length}</span>
            </SectionLabel>
            <ul className="flex flex-col gap-2">
              {c.notes.map((n) => (
                <BoardCard
                  key={n.id}
                  note={n}
                  current={currentId === n.id}
                  kind={kind}
                  columns={targets}
                  column={c}
                  tags={n.tags.filter((t) => !isGrouping(groupBy, t))}
                  onMove={move}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <ListEnd listed={listed} />
    </>
  );
}
