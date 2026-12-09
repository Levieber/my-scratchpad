import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { NoteCard } from "@/web/components/notes/note-card";
import { NoteRow } from "@/web/components/notes/note-row";
import { PageSection } from "@/web/components/shell/page";
import type { Listed } from "@/web/hooks/listed.hook";
import type { Note } from "@/web/lib/api";
import { groupNotes } from "@/web/lib/listing";

// A section's id, from its label ("This week" → "this-week"), for its heading to name it.
const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/**
 * The notes as rows (the list) or cards (the grid): with `sections`, grouped by when they changed,
 * the pinned ones first, each a part of the page (`PageSection`); otherwise in the order given.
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
      ? "grid grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] items-stretch gap-2"
      : "grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] items-stretch gap-3"
    : undefined;
  const notes = [...top, ...rest];
  const sections = [
    ...(top.length ? [{ label: "Pinned", notes: top, pinned: true }] : []),
    ...groupNotes(rest).map((g) => ({ ...g, pinned: false })),
  ];

  return (
    <>
      {grouped ? (
        <div className="flex flex-col gap-6 max-wide:gap-5">
          {sections.map((s) => (
            <PageSection key={s.label} id={`notes-${slug(s.label)}`} title={s.label}>
              <ul className={list}>{s.notes.map((n) => item(n, s.pinned))}</ul>
            </PageSection>
          ))}
        </div>
      ) : (
        <ul className={list}>{notes.map((n) => item(n))}</ul>
      )}
      <ListEnd listed={listed} />
    </>
  );
}
