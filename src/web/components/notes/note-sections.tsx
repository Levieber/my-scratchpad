import { GroupHeading, GroupMore } from "@/web/components/notes/group-parts";
import { GroupsBar } from "@/web/components/notes/groups-picker";
import { ListEnd } from "@/web/components/notes/list-end";
import { MoveTo } from "@/web/components/notes/move-to";
import { NoteRow } from "@/web/components/notes/note-row";
import { OverallTotals } from "@/web/components/notes/totals-line";
import { useGroups } from "@/web/hooks/groups.hook";
import type { Listed } from "@/web/hooks/listed.hook";
import { isGrouping } from "@/web/lib/board";

/**
 * Sections: the board's groups stacked, each a sheet holding a compact list, which reads on
 * a phone as well as on a wide screen. A group with nothing in it isn't shown, yet a note can
 * still be moved to it from its menu's "Move to". The same rules as a board: each group against
 * its limit, and its latest only, with "All N in …", when it keeps a few.
 */
export function NoteSections({ listed }: { listed: Listed }) {
  const { top, rest, currentId } = listed;
  const g = useGroups([...top, ...rest]);
  return (
    <>
      <GroupsBar layout="sections" said={g.said} />
      <OverallTotals grouped className="mb-2" />
      <div className="flex flex-col gap-3">
        {g.groups
          .filter((c) => c.notes.length > 0)
          .map((c) => (
            <section
              key={c.key}
              aria-label={c.label}
              className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2.5"
            >
              <GroupHeading group={c} answered={listed.answered} />
              <ul className="flex flex-col">
                {c.shown.map((n) => (
                  <NoteRow
                    key={n.id}
                    note={n}
                    inPinned={false}
                    tags={n.tags.filter((t) => !isGrouping(g.groupBy, t))}
                    current={currentId === n.id}
                    menu={
                      g.targets.length > 0 && (
                        <MoveTo note={n} column={c} columns={g.targets} onMove={g.move} />
                      )
                    }
                  />
                ))}
              </ul>
              <GroupMore group={c} groupBy={g.groupBy} />
            </section>
          ))}
      </div>
      <ListEnd listed={listed} standIn="rows" />
    </>
  );
}
