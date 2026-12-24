import { sortOfOption } from "@/modules/views/domain/sorting";
import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { NoteCard } from "@/web/components/notes/note-card";
import { NoteRow } from "@/web/components/notes/note-row";
import { PageSection } from "@/web/components/shell/page";
import type { Listed } from "@/web/hooks/listed.hook";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { groupNotes } from "@/web/lib/listing";

/**
 * The notes as rows (the list) or cards (the grid): with `sections`, grouped by when they changed,
 * the pinned ones first, each a part of the page (`PageSection`); otherwise in the order given.
 */
export function NoteList({ listed, grid }: { listed: Listed; grid: boolean }) {
  const { sections: byAge, compact, options } = useLayoutSettings();
  // A list in another order than the latest first is one run, which date headings would break.
  const grouped = byAge && !sortOfOption(options.get("sort"));
  const { top, rest, currentId } = listed;
  const item = (n: Note, inPinned = false) => {
    const props = { note: n, inPinned, current: currentId === n.id };
    return grid ? <NoteCard key={n.id} {...props} /> : <NoteRow key={n.id} {...props} />;
  };
  const list = grid
    ? compact
      ? "grid grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] items-stretch gap-2"
      : "grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] items-stretch gap-3"
    : undefined;
  const notes = [...top, ...rest];
  const sections = [
    ...(top.length ? [{ label: t.notes.pinned, notes: top, pinned: true }] : []),
    ...groupNotes(rest).map((g) => ({ ...g, pinned: false })),
  ];

  return (
    <>
      {grouped ? (
        <div className="flex flex-col gap-6 max-wide:gap-5">
          {sections.map((s) => (
            <PageSection key={s.label} title={s.label}>
              <ul className={list}>{s.notes.map((n) => item(n, s.pinned))}</ul>
            </PageSection>
          ))}
        </div>
      ) : (
        <ul className={list}>{notes.map((n) => item(n))}</ul>
      )}
      <ListEnd listed={listed} standIn={grid ? "cards" : "rows"} />
    </>
  );
}
