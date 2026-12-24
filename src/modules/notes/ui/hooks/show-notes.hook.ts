import { focusSearch, newNote } from "@/app/ui/hooks/focus";
import {
  currentRouterState,
  navigateCloseNote,
  navigateNotes,
  usePage,
} from "@/app/ui/hooks/route.hook";
import { session } from "@/modules/editor/ui/helpers/session";
import { useEditor } from "@/modules/editor/ui/hooks/editor.hook";
import { useViews } from "@/modules/notes/ui/hooks/notes.hook";
import { applySearch, currentSearch, setSpace } from "@/modules/search/ui/hooks/search.hook";
import type { Layout } from "@/modules/views/domain/layouts";
import { layoutFor, pickLayout } from "@/modules/views/ui/hooks/layout.hook";
import { viewOf } from "@/modules/views/ui/hooks/views.hook";

/**
 * Navigates to the notes list for All notes or a saved view, closing any open note, applying the
 * query immediately, and pushing a single browser history entry with the resolved layout. The
 * Space stays as it is, unless `space` names another (null: every one).
 */
export function useShowNotes() {
  const { views } = useViews();
  return (q: string, space = currentSearch().space) => {
    if (session.getSnapshot().open) session.close();
    applySearch(q);
    setSpace(space);
    const view = viewOf(views, q)?.name ?? null;
    navigateNotes({ q: view ? "" : q, view, layout: layoutFor(q, views), space, sort: null });
  };
}

/**
 * Opens `q` shown as `layout`, for this search only: a group's "All N in …" opens it as a list,
 * leaving this device's preference and the view as they are.
 */
export function useOpenAs() {
  const show = useShowNotes();
  return (q: string, layout: Layout, space?: string | null) => {
    pickLayout({ q, view: null, layout });
    show(q, space);
  };
}

/** Whether the notes' list is on the page now: the notes, and no note open on them. */
export function useListShown() {
  const page = usePage();
  const { open } = useEditor();
  return page === "notes" && !open;
}

/**
 * Brings the notes list onto the canvas when on another page or inside an open note, pushing one
 * history entry; a no-op if already showing the list (so live search typing never pushes per key).
 */
export function toNotesList() {
  const { route, opening } = currentRouterState();
  if (route.page === "notes" && !session.getSnapshot().open && opening === null) return;
  if (session.getSnapshot().open) session.close();
  navigateCloseNote();
}

/** Focuses the search box if one is shown, else opens `/notes` and focuses its toolbar search. */
export function openSearch() {
  if (focusSearch()) return;
  toNotesList();
  requestAnimationFrame(() => {
    focusSearch();
  });
}

/** A new note, from any page: the notes take the canvas for it. */
export function startNote(tags = "") {
  newNote({ tags });
}
