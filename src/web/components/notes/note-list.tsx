import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { NoteCard } from "@/web/components/notes/note-card";
import { NoteRow } from "@/web/components/notes/note-row";
import { SectionLabel } from "@/web/components/shell/section-label";
import type { Listed } from "@/web/hooks/listed.hook";
import type { Note } from "@/web/lib/api";
import { groupNotes } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

/**
 * The notes as rows (the list) or cards (the grid): with `sections`, grouped by when they changed,
 * the pinned ones first; otherwise in the order given.
 */
export function NoteList({ listed, grid }: { listed: Listed; grid: boolean }) {
  const { sections: grouped, compact } = useLayoutSettings();
  const { top, rest, currentId, kind } = listed;
  const item = (n: Note, inPinned = false) => {
    const props = { note: n, inPinned, current: currentId === n.id, kind };
    return grid ? <NoteCard key={n.id} {...props} /> : <NoteRow key={n.id} {...props} />;
  };
  const list = grid
    ? compact
      ? "grid grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] gap-2"
      : "grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-3"
    : undefined;
  const notes = [...top, ...rest];
  const sections = [
    ...(top.length ? [{ label: "Pinned", notes: top, pinned: true }] : []),
    ...groupNotes(rest).map((g) => ({ ...g, pinned: false })),
  ];

  return (
    <>
      {grouped ? (
        sections.map((s) => (
          <section
            key={s.label}
            className={cn("group/section", grid && "mb-3")}
            aria-label={s.label}
          >
            <SectionLabel className="mx-2.5 mt-3 mb-1 group-first/section:mt-0">
              {s.label}
            </SectionLabel>
            <ul className={list}>{s.notes.map((n) => item(n, s.pinned))}</ul>
          </section>
        ))
      ) : (
        <ul className={list}>{notes.map((n) => item(n))}</ul>
      )}
      <ListEnd listed={listed} />
    </>
  );
}
