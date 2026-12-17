import { useEffect, useRef } from "react";

import { loadNote, useEditor } from "@/web/hooks/editor.hook";
import { pickLayout, useLayout } from "@/web/hooks/layout.hook";
import { useViewsQuery } from "@/web/hooks/notes.hook";
import {
  currentRoute,
  popRoute,
  setOpeningNote,
  settleView,
  showInAddress,
  useRouterState,
} from "@/web/hooks/route.hook";
import { applySearch, setSpace, useSearch } from "@/web/hooks/search.hook";
import { isNamed, viewOf } from "@/web/hooks/views.hook";
import { leaveField, session } from "@/web/lib/session";

/**
 * Shows what the address names, after it moved on its own: Back or Forward, here or while the
 * sign-in screen stood in the app's place.
 */
export function followAddress() {
  // Only left, not committed: flush, open, close or the field's own autosave send what is unsent.
  if (session.getSnapshot().open) leaveField();
  const next = popRoute();
  if (next.page !== "notes") {
    session.flush();
    setOpeningNote(null);
    return;
  }
  if (!next.view) applySearch(next.q, next.sort);
  setSpace(next.space);
  pickLayout(next);
  const snap = session.getSnapshot();
  if (!next.note) {
    setOpeningNote(null);
    session.close();
  } else if (snap.open && snap.current?.id === next.note) {
    setOpeningNote(null);
  } else {
    void loadNote(next.note);
  }
}

/**
 * Keeps the browser address and app state in sync (lib/routes.ts, lib/router.ts):
 * - loads the note or saved view named by the initial URL;
 * - handles `popstate` (Back/Forward), flushing unsaved edits and restoring page, note, search,
 *   Space and layout synchronously without clobbering the popped history entry;
 * - reflects incremental in-place updates (debounced search typing, layout and Space picks,
 *   newly-saved note ids) via `replaceState`. A saved view's search is named by the view, so a
 *   link follows the view when its search changes.
 */
export function useAddress() {
  const { asked, space, sort } = useSearch();
  const { layout, unknown } = useLayout();
  const { open, current } = useEditor();
  const { opening, pendingView, popSeq } = useRouterState();
  const { data: views } = useViewsQuery();
  const lastPopSeq = useRef(popSeq);

  useEffect(() => {
    const id = currentRoute().note;
    if (id) void loadNote(id);
  }, []);

  useEffect(() => {
    window.addEventListener("popstate", followAddress);
    return () => window.removeEventListener("popstate", followAddress);
  }, []);

  useEffect(() => {
    if (!pendingView || !views) return;
    const named = views.find((v) => isNamed(v, pendingView));
    applySearch(named ? named.query : currentRoute().q);
    settleView();
  }, [pendingView, views]);

  const view = pendingView ?? viewOf(views ?? [], asked)?.name ?? null;
  const note = opening ?? (open ? (current?.id ?? null) : null);

  useEffect(() => {
    if (lastPopSeq.current !== popSeq) {
      lastPopSeq.current = popSeq;
      return;
    }
    // A view keeps its own order; a search's is in the address.
    showInAddress({
      q: view ? "" : asked,
      layout: unknown ?? layout,
      note,
      view,
      space,
      sort: view ? null : sort,
    });
  }, [asked, layout, unknown, note, view, space, sort, popSeq]);
}
