import { createContext, useContext } from "react";

import type { Note } from "@/app/ui/helpers/api";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { QuietLinkButton } from "@/shared/ui/components/content/quiet";
import { t } from "@/shared/ui/helpers/lang";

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
          void openNote(id);
        }}
      >
        <span className="sr-only">{t.common.under} </span>
        {title}
      </QuietLinkButton>
      {suffix}
    </>
  );
}
