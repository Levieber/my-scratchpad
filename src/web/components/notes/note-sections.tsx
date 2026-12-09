import { useState } from "react";

import { GroupByPicker } from "@/web/components/notes/group-by";
import { GroupHeading, GroupMore } from "@/web/components/notes/group-parts";
import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { MoveTo } from "@/web/components/notes/move-to";
import { NoteRow } from "@/web/components/notes/note-row";
import { useGroups } from "@/web/hooks/groups.hook";
import type { Listed } from "@/web/hooks/listed.hook";
import type { Note } from "@/web/lib/api";
import { type Column, isGrouping } from "@/web/lib/board";
import { latestOf, rulesFor } from "@/web/lib/groups";

/**
 * Sections (#25): the board's groups stacked, each a sheet holding a compact list, which reads on
 * a phone as well as on a wide screen. A group with nothing in it isn't shown, yet a note can
 * still be moved to it from its menu's "Move to". The same rules as a board: each group against
 * its limit, and its latest only, with "All N in …", when it keeps a few.
 */
export function NoteSections({ listed }: { listed: Listed }) {
  const { top, rest, currentId } = listed;
  const { editable, columnsInToolbar } = useLayoutSettings();
  const g = useGroups([...top, ...rest]);
  const { rowsBy: _, onRowsByChange: __, ...picker } = g.picker;
  const [said, setSaid] = useState("");
  const move = (note: Note, to: Column) => {
    g.move(note, to);
    setSaid(`Moved “${note.title}” to ${to.label}`);
  };
  return (
    <>
      {editable && !columnsInToolbar && (
        <div className="mb-2 flex items-center gap-2">
          <GroupByPicker {...picker} />
        </div>
      )}
      <output className="sr-only">{said}</output>
      <div className="flex flex-col gap-3">
        {g.columns
          .filter((c) => c.notes.length > 0)
          .map((c) => {
            const rules = rulesFor(g.rules, c);
            const { notes, more } = latestOf(c, rules);
            return (
              <section
                key={c.key}
                aria-label={c.label}
                className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2.5"
              >
                <GroupHeading column={c} rules={rules} />
                <ul className="flex flex-col">
                  {notes.map((n) => (
                    <NoteRow
                      key={n.id}
                      note={n}
                      inPinned={false}
                      tags={n.tags.filter((t) => !isGrouping(g.groupBy, t))}
                      current={currentId === n.id}
                      menu={
                        g.targets.length > 0 && (
                          <MoveTo note={n} column={c} columns={g.targets} onMove={move} />
                        )
                      }
                    />
                  ))}
                </ul>
                <GroupMore column={c} groupBy={g.groupBy} more={more} />
              </section>
            );
          })}
      </div>
      <ListEnd listed={listed} />
    </>
  );
}
