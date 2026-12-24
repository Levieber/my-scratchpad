import type { Listed } from "@/app/ui/hooks/listed.hook";
import { ListEnd } from "@/modules/notes/ui/components/list-end";
import { useSpaceNames } from "@/modules/notes/ui/hooks/spaces.hook";
import { BoardColumn } from "@/modules/views/ui/components/board-column";
import { GroupHeading, GroupMore } from "@/modules/views/ui/components/group-parts";
import { GroupsBar } from "@/modules/views/ui/components/groups-picker";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { OverallTotals } from "@/modules/views/ui/components/totals-line";
import { columnOf } from "@/modules/views/ui/helpers/board";
import { lanesOf } from "@/modules/views/ui/helpers/groups";
import { useColumnsEnd } from "@/modules/views/ui/hooks/columns-end.hook";
import { useGroups } from "@/modules/views/ui/hooks/groups.hook";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { Skeleton } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/** A row of every column, narrow enough that a status board's five fit a laptop beside the rail. */
const ROW = "grid auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3";

/**
 * The notes in columns by tag (`options.groupBy`, status:todo / doing / later / done by default),
 * each against its limit and showing its latest if it keeps a few (`options.groups`). Moving a
 * note changes its tags through the outbox, so it works offline and shows in its history. On a
 * wide screen it takes what room its page has, so that its headings and its sideways scrollbar
 * never leave the screen: each column's cards scroll on their own. On a phone the columns stack,
 * and inside a note they wrap. On a wide screen with every Space shown, `options.rowsBy: space`
 * lays them in a row per Space, which scroll together under one heading each: a limit, or the
 * latest, is for the whole column, whichever Spaces its notes are in. Where the notes aren't yours
 * to change (a shared note's page), the columns that hold notes are only shown: no picker, no
 * drag, no "Move to".
 */
export function NoteBoard({ listed }: { listed: Listed }) {
  const { top, rest, currentId } = listed;
  const { compact, fills = false, lanes } = useLayoutSettings();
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

  const columnsEnd = useColumnsEnd(listed, fills);
  // While a new search loads over one with nothing in any column, its zeros are not this search's.
  const counted = listed.answered && !(listed.loading && shown.length === 0);

  return (
    <>
      <GroupsBar layout="board" said={g.said} />
      <OverallTotals grouped className="mb-2" />
      {rows.length > 0 ? (
        <div
          data-slot="pad-board"
          data-keep-scroll="board"
          // What has the focus is never under the headings.
          className="min-h-0 flex-1 scroll-pt-9 overflow-auto"
        >
          {/* As wide as its columns, so the headings that stick to the top cover them all. */}
          <div className="flex min-w-min flex-col gap-3 pb-2">
            <div className={cn(ROW, "sticky top-0 z-20 bg-background py-1")}>
              {g.groups.map((c) => (
                <GroupHeading key={c.key} group={c} answered={counted} className="px-2.5" />
              ))}
            </div>
            {rows.map((lane) => (
              <section key={lane.key} aria-label={lane.label} className="flex flex-col gap-2">
                <SectionLabel className="sticky left-1 mx-1 self-start">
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
                            <p className="mx-1 text-caption text-muted-foreground">
                              {t.groups.nothingHere}
                            </p>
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
          <div className="sticky left-0">
            <ListEnd listed={listed} />
          </div>
        </div>
      ) : (
        <div
          ref={columnsEnd}
          data-slot="pad-board"
          data-keep-scroll="board"
          className={
            compact
              ? // Inside a note, which can't scroll sideways without hiding a column: they wrap.
                "grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-3"
              : fills
                ? cn(
                    ROW,
                    "min-h-0 flex-1 grid-rows-[minmax(0,1fr)] overflow-x-auto overflow-y-hidden pb-2",
                  )
                : "flex flex-col gap-3"
          }
        >
          {g.groups.map((c) => (
            <BoardColumn
              key={c.key}
              column={c}
              cards={c.shown}
              {...board}
              scrolls={fills}
              above={<GroupHeading group={c} answered={counted} className="mb-2" />}
              below={
                <>
                  {!listed.answered && c.shown.length === 0 && (
                    <Skeleton shape="cards" className="mt-2 min-h-0 overflow-hidden" />
                  )}
                  <GroupMore group={c} groupBy={g.groupBy} className="mt-2" />
                </>
              }
            />
          ))}
        </div>
      )}
      {rows.length === 0 && <ListEnd listed={listed} pressed={fills} quiet />}
    </>
  );
}
