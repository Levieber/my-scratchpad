import { lazy, Suspense } from "react";

import type { Layout } from "@/shared/layouts";
import {
  type LayoutSettings,
  LayoutSettingsProvider,
} from "@/web/components/notes/layout-settings";
import { NoteBoard } from "@/web/components/notes/note-board";
import { NoteList } from "@/web/components/notes/note-list";
import { PageTree } from "@/web/components/notes/page-tree";
import { ParentTitles } from "@/web/components/notes/parent-page";
import type { Listed } from "@/web/hooks/listed.hook";
import { useParentTitles } from "@/web/hooks/pages.hook";
import { useWide } from "@/web/hooks/wide.hook";
import { parentsOf } from "@/web/lib/listing";

// TanStack Table comes with the table alone: a chunk of its own, loaded when it is first shown.
const NoteTable = lazy(() =>
  import("@/web/components/notes/note-table").then((m) => ({ default: m.NoteTable })),
);

/**
 * The layout shown for `layout`: beside an open note the column is for moving between notes, so
 * it is the list, or the pages' tree, which is made for that; a phone's screen shows the list in
 * place of the table, which needs the room.
 */
export function useShownLayout(layout: Layout, beside = false): Layout {
  const wide = useWide();
  return (beside && layout !== "pages") || (layout === "table" && !wide) ? "list" : layout;
}

/**
 * Notes in a layout, wherever they are shown: the main list, a view embedded in a note, a shared
 * note's page. Each layout is this one component in every place; a place only says how it differs
 * (`settings`), never keeps a copy of its own.
 */
export function NoteLayout({
  layout,
  listed,
  settings,
  beside = false,
}: {
  layout: Layout;
  listed: Listed;
  settings: LayoutSettings;
  /** Beside the editor rather than the whole screen. */
  beside?: boolean;
}) {
  const shown = useShownLayout(layout, beside);
  // A shared note's page says nothing of where a note lives; the tree shows it already.
  const named = settings.editable && shown !== "pages";
  const parents = useParentTitles(
    named ? parentsOf([...listed.top, ...listed.rest], settings.here) : [],
  );
  return (
    <LayoutSettingsProvider value={settings}>
      <ParentTitles value={parents}>
        {shown === "pages" ? (
          <PageTree listed={listed} />
        ) : shown === "board" ? (
          <NoteBoard listed={listed} />
        ) : shown === "table" ? (
          <Suspense>
            <NoteTable listed={listed} />
          </Suspense>
        ) : (
          <NoteList listed={listed} grid={shown === "grid"} />
        )}
      </ParentTitles>
    </LayoutSettingsProvider>
  );
}
