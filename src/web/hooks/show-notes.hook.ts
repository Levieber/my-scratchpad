import { useEditor } from "@/web/hooks/editor.hook";
import { newNote } from "@/web/hooks/focus";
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
    if (currentRoute().page !== "notes") go("notes");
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

/**
 * A plain click on a link of the app's own stays in the app; one that asks for a new tab or
 * window (a modifier, the middle button) is left to the browser, which opens the link's address.
 */
export const inApp = (event: React.MouseEvent, run: () => void) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
    return;
  event.preventDefault();
  run();
};

/** A new note, from any page: the notes take the canvas for it. */
export function startNote() {
  if (currentRoute().page !== "notes") go("notes");
  newNote();
}
