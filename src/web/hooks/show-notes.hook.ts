import { useEditor } from "@/web/hooks/editor.hook";
import { focusSearch, newNote } from "@/web/hooks/focus";
import { currentRoute, go, usePage } from "@/web/hooks/route.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { session } from "@/web/lib/session";

/**
 * Shows the notes a search lists, from wherever the person is: another page, or a note open on
 * the whole canvas, which the list then takes back. What the rail's views and its search do.
 */
export function useShowNotes() {
  const { filter } = useSearch();
  return (q: string) => {
    toNotes();
    if (session.getSnapshot().open) session.close();
    filter(q);
  };
}

/** Whether the notes' list is on the page now: the notes, and no note open on them. */
export function useListShown() {
  const page = usePage();
  const { open } = useEditor();
  return page === "notes" && !open;
}

/** To the notes' page, from wherever the person is: where a note, or the list, is shown. */
export function toNotes() {
  if (currentRoute().page !== "notes") go("notes");
}

/** Focuses the search box if one is shown, else opens `/notes` and focuses its toolbar search. */
export function openSearch() {
  if (focusSearch()) return;
  toNotes();
  if (session.getSnapshot().open) session.close();
  requestAnimationFrame(() => {
    focusSearch();
  });
}

/** A new note, from any page: the notes take the canvas for it. */
export function startNote(tags = "") {
  toNotes();
  newNote("", null, tags);
}
