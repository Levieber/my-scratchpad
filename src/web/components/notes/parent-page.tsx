import { createContext, useContext } from "react";

import { QuietLinkButton } from "@/web/components/shell/quiet";
import { openNote } from "@/web/hooks/editor.hook";
import { toNotes } from "@/web/hooks/show-notes.hook";
import type { Note } from "@/web/lib/api";

/** The titles of the pages a layout's notes are under, by id: those it names (NoteLayout). */
export const ParentTitles = createContext<ReadonlyMap<string, string>>(new Map());

/**
 * The page a note is under, opening it, then `suffix`. Nothing for a note at the top, or under a
 * page its layout doesn't name (NoteLayout says which).
 */
export function ParentPage({ note, suffix }: { note: Note; suffix?: string }) {
  const id = note.parent_id;
  const title = useContext(ParentTitles).get(id ?? "");
  if (!id || title === undefined) return null;
  return (
    <>
      <QuietLinkButton
        // Above a card's or a row's cover (CoverButton), and a target's height without making its
        // line taller than the meta line's text. Only the parent, never the whole path, so it
        // stays one line.
        className="relative z-10 -my-1 max-w-40 text-left"
        onClick={() => {
          toNotes();
          void openNote(id);
        }}
      >
        <span className="sr-only">Under </span>
        {title}
      </QuietLinkButton>
      {suffix}
    </>
  );
}
