import { useState } from "react";

import { BoardColumn } from "@/web/components/notes/board-column";
import { GroupByPicker } from "@/web/components/notes/group-by";
import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { SectionLabel } from "@/web/components/shell/section-label";
import { useGroups } from "@/web/hooks/groups.hook";
import type { Listed } from "@/web/hooks/listed.hook";
import { useSpaceNames } from "@/web/hooks/spaces.hook";
import type { Note } from "@/web/lib/api";
import { type Column, columnOf } from "@/web/lib/board";
import { lanesOf, rulesFor } from "@/web/lib/groups";
import { cn } from "@/web/lib/utils";

/**
 * The notes in columns by tag (`options.groupBy`, status:todo / doing / later / done by default),
 * each against its limit and showing its latest if it keeps a few (`options.groups`). Moving a
 * note changes its tags through the outbox, so it works offline and shows in its history. On a
 * phone the columns stack, and inside a note they wrap. On a wide screen with every Space shown,
 * `options.rowsBy: space` lays them in a row per Space. Where the notes aren't yours to change (a
 * shared note's page), the columns that hold notes are only shown: no picker, no drag, no "Move
 * to".
 */
export function NoteBoard({ listed }: { listed: Listed }) {
  const { top, rest, currentId } = listed;
  const { editable, compact, columnsInToolbar, lanes } = useLayoutSettings();
  const notes = [...top, ...rest];
  const g = useGroups(notes);
  const names = useSpaceNames();
  const [said, setSaid] = useState("");
  const move = (note: Note, to: Column) => {
    g.move(note, to);
    setSaid(`Moved “${note.title}” to ${to.label}`);
  };
  const noteOf = (id: string) => {
    const from = columnOf(g.columns, id);
    const note = from?.notes.find((n) => n.id === id);
    return note && from && { note, from };
  };
  const row = (columns: readonly Column[], space?: string) =>
    columns.map((c) => (
      <BoardColumn
        key={c.key}
        column={c}
        rules={rulesFor(g.rules, c)}
        groupBy={g.groupBy}
        targets={g.targets}
        currentId={currentId}
        noteOf={noteOf}
        onMove={move}
        space={space}
      />
    ));
  const byLane = lanes && !compact && g.rowsBy === "space";

  return (
    <>
      {editable && !columnsInToolbar && (
        <div className="mb-2 flex items-center gap-2">
          <GroupByPicker {...g.picker} />
        </div>
      )}
      <output className="sr-only">{said}</output>
      {byLane ? (
        <div className="flex flex-col gap-4 overflow-x-auto pb-2">
          {lanesOf(notes, names).map((lane) => {
            const held = new Set(lane.notes.map((n) => n.id));
            const columns = g.columns.map((c) => ({
              ...c,
              notes: c.notes.filter((n) => held.has(n.id)),
            }));
            return (
              <section key={lane.key} aria-label={lane.label} className="flex flex-col gap-2">
                <SectionLabel className="mx-1">{lane.label}</SectionLabel>
                <div className="grid auto-cols-[minmax(11rem,1fr)] grid-flow-col gap-3">
                  {row(columns, lane.key)}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div
          className={cn(
            compact
              ? // Inside a note, which can't scroll sideways without hiding a column: they wrap.
                "grid grid-cols-[repeat(auto-fill,minmax(min(13rem,100%),1fr))] gap-3"
              : // Narrow enough that a status board's five fit a laptop beside the rail; more scroll.
                "flex flex-col gap-3 wide:grid wide:auto-cols-[minmax(11rem,1fr)] wide:grid-flow-col wide:overflow-x-auto wide:pb-2",
          )}
        >
          {row(g.columns)}
        </div>
      )}
      <ListEnd listed={listed} />
    </>
  );
}
