import { useEffect, useRef, useState } from "react";

import { openNote, useEditor } from "@/web/hooks/editor.hook";
import { useLayout } from "@/web/hooks/layout.hook";
import { useViewsQuery } from "@/web/hooks/notes.hook";
import { currentRoute, showInAddress } from "@/web/hooks/route.hook";
import { useSearch } from "@/web/hooks/search.hook";

/**
 * Keeps the address saying what the notes show (lib/routes.ts): the search once typing pauses,
 * the layout, and the open note; opens the note or saved view the address named when the app started.
 */
export function useAddress() {
  const { asked, filter } = useSearch();
  const { layout, unknown } = useLayout();
  const { open, current } = useEditor();
  const views = useViewsQuery();
  // Until the note or view the address names has loaded (or failed to), the address keeps naming it.
  const [opening, setOpening] = useState(() => currentRoute().note);
  const [initialView] = useState(() => currentRoute().view);
  const appliedView = useRef(false);

  const matchedView =
    initialView && views.data !== undefined
      ? views.data.find(
          (v) =>
            v.id === initialView ||
            v.name.trim().toLowerCase() === initialView.trim().toLowerCase(),
        )
      : undefined;

  useEffect(() => {
    const id = currentRoute().note;
    if (id) void openNote(id).finally(() => setOpening(null));
  }, []);

  useEffect(() => {
    if (appliedView.current || !initialView || views.data === undefined) return;
    appliedView.current = true;
    if (matchedView) filter(matchedView.query);
  }, [initialView, views.data, matchedView, filter]);

  const pendingView =
    initialView &&
    (views.data === undefined || (matchedView !== undefined && asked !== matchedView.query))
      ? initialView
      : null;
  const note = opening ?? (open ? (current?.id ?? null) : null);
  useEffect(
    () => showInAddress({ q: asked, layout: unknown ?? layout, note, view: pendingView }),
    [asked, layout, unknown, note, pendingView],
  );
}
