import { BoardColumn } from "@/web/components/notes/board-column";
import { GroupHeading, GroupMore } from "@/web/components/notes/group-parts";
import { GroupsBar } from "@/web/components/notes/groups-picker";
import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { SectionLabel } from "@/web/components/shell/section-label";
import { useGroups } from "@/web/hooks/groups.hook";
import type { Listed } from "@/web/hooks/listed.hook";
import { useSpaceNames } from "@/web/hooks/spaces.hook";
import { columnOf } from "@/web/lib/board";
import { lanesOf } from "@/web/lib/groups";
import { cn } from "@/web/lib/utils";

/** A row of every column, each as wide as the one above it. */
const ROW = "grid auto-cols-[minmax(11rem,1fr)] grid-flow-col gap-3";

/**
 * The notes in columns by tag (`options.groupBy`, status:todo / doing / later / done by default),
 * each against its limit and showing its latest if it keeps a few (`options.groups`). Moving a
 * note changes its tags through the outbox, so it works offline and shows in its history. On a
 * phone the columns stack, and inside a note they wrap. On a wide screen with every Space shown,
 * `options.rowsBy: space` lays them in a row per Space under one heading each: a limit, or the
 * latest, is for the whole column, whichever Spaces its notes are in. Where the notes aren't yours
 * to change (a shared note's page), the columns that hold notes are only shown: no picker, no
 * drag, no "Move to".
 */
export function NoteBoard({ listed }: { listed: Listed }) {
  const { top, rest, currentId } = listed;
  const { compact, lanes } = useLayoutSettings();
  const g = useGroups([...top, ...rest]);
  const names = useSpaceNames();
  const noteOf = (id: string) => {
    const from = columnOf(g.groups, id);
    const note = from?.notes.find((n) => n.id === id);
    return note && from && { note, from };
  };
  const board = { groupBy: g.groupBy, targets: g.targets, currentId, noteOf, onMove: g.move };
  const shown = g.groups.flatMap((c) => c.shown);
  const rows = lanes && !compact && g.rowsBy === "space" ? lanesOf(shown, names) : [];

  return (
    <>
      <GroupsBar layout="board" said={g.said} />
      {rows.length > 0 ? (
        <div className="flex flex-col gap-3 overflow-x-auto pb-2">
          <div className={ROW}>
            {g.groups.map((c) => (
              <GroupHeading key={c.key} group={c} className="px-2.5" />
            ))}
          </div>
          {rows.map((lane) => (
            <section key={lane.key} aria-label={lane.label} className="flex flex-col gap-2">
              <SectionLabel className="mx-1">
                {lane.label} <span className="font-normal tabular-nums">{lane.notes.length}</span>
              </SectionLabel>
              <div className={ROW}>
                {g.groups.map((c) => {
                  const cards = c.shown.filter((n) => lane.notes.includes(n));
                  const more = lane === rows.at(-1) && c.shown.length < c.notes.length;
                  return (
                    <BoardColumn
                      key={c.key}
                      column={c}
                      cards={cards}
                      {...board}
                      above={
                        cards.length === 0 &&
                        !more && (
                          <p className="mx-1 text-caption text-muted-foreground">Nothing here.</p>
                        )
                      }
                      below={more && <GroupMore group={c} groupBy={g.groupBy} className="mt-2" />}
                    />
                  );
                })}
              </div>
            </section>
          ))}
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
          {g.groups.map((c) => (
            <BoardColumn
              key={c.key}
              column={c}
              cards={c.shown}
              {...board}
              above={<GroupHeading group={c} className="mb-2" />}
              below={<GroupMore group={c} groupBy={g.groupBy} className="mt-2" />}
            />
          ))}
        </div>
      )}
      <ListEnd listed={listed} />
    </>
  );
}
