import { useEffect, useRef } from "react";

import { loadNote, useEditor } from "@/web/hooks/editor.hook";
import { syncPickedLayout, useLayout } from "@/web/hooks/layout.hook";
import { useViewsQuery } from "@/web/hooks/notes.hook";
import {
  currentRoute,
  popRoute,
  setOpeningNote,
  showInAddress,
  useRouterState,
} from "@/web/hooks/route.hook";
import { applySearch, useSearch } from "@/web/hooks/search.hook";
import { session } from "@/web/lib/session";

/**
 * Keeps the browser address and app state in sync (lib/routes.ts, lib/router.ts):
 * - loads the note or saved view named by the initial URL;
 * - handles `popstate` (Back/Forward), flushing unsaved edits and restoring page, note, search
 *   and layout synchronously without clobbering the popped history entry;
 * - reflects incremental in-place updates (debounced search typing, layout picks, resolved views,
 *   newly-saved note ids) via `replaceState`.
 */
export function useAddress() {
  const { asked } = useSearch();
  const { layout, unknown } = useLayout();
  const { open, current } = useEditor();
  const { route, opening, popSeq } = useRouterState();
  const views = useViewsQuery();
  const lastPopSeq = useRef(popSeq);

  const pendingViewName = route.page === "notes" ? route.view : null;
  const matchedView =
    pendingViewName && views.data !== undefined
      ? views.data.find(
          (v) =>
            v.id === pendingViewName ||
            v.name.trim().toLowerCase() === pendingViewName.trim().toLowerCase(),
        )
      : undefined;

  useEffect(() => {
    const id = currentRoute().note;
    if (id) void loadNote(id);
  }, []);

  useEffect(() => {
    const onPop = () => {
      const next = popRoute();
      if (next.page !== "notes") {
        session.flush();
        setOpeningNote(null);
        return;
      }
      if (!next.view) applySearch(next.q);
      syncPickedLayout(next.q, next.layout);
      const snap = session.getSnapshot();
      if (!next.note) {
        setOpeningNote(null);
        session.close();
      } else if (snap.open && snap.current?.id === next.note) {
        setOpeningNote(null);
      } else {
        void loadNote(next.note);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!pendingViewName || views.data === undefined) return;
    if (matchedView) applySearch(matchedView.query);
  }, [pendingViewName, views.data, matchedView]);

  const pendingView =
    pendingViewName &&
    (views.data === undefined || (matchedView !== undefined && asked !== matchedView.query))
      ? pendingViewName
      : null;
  const note = opening ?? (open ? (current?.id ?? null) : null);

  useEffect(() => {
    if (lastPopSeq.current !== popSeq) {
      lastPopSeq.current = popSeq;
      return;
    }
    showInAddress({ q: asked, layout: unknown ?? layout, note, view: pendingView });
  }, [asked, layout, unknown, note, pendingView, popSeq]);
}
