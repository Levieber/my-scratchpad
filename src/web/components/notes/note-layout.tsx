import { lazy, Suspense } from "react";

import { type Layout, readTableNarrow } from "@/shared/layouts";
import { orderNotes, sortOfOption } from "@/shared/sorting";
import {
  type LayoutSettings,
  LayoutSettingsProvider,
} from "@/web/components/notes/layout-settings";
import { NoteBoard } from "@/web/components/notes/note-board";
import { NoteList } from "@/web/components/notes/note-list";
import { NoteSections } from "@/web/components/notes/note-sections";
import { PageTree } from "@/web/components/notes/page-tree";
import { ParentTitles } from "@/web/components/notes/parent-page";
import { PropertyContextProvider } from "@/web/components/notes/property-context";
import { Loading } from "@/web/components/shell/loading";
import {
  LoadingBadge,
  LoadingBar,
  useLoadingPhase,
  usePageBusy,
} from "@/web/components/shell/loading-bar";
import type { Listed } from "@/web/hooks/listed.hook";
import { useParentTitles } from "@/web/hooks/pages.hook";
import { useWide } from "@/web/hooks/wide.hook";
import { parentsOf } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

// TanStack Table comes with the table alone: a chunk of its own, loaded when it is first shown.
const NoteTable = lazy(() =>
  import("@/web/components/notes/note-table").then((m) => ({ default: m.NoteTable })),
);

/**
 * The layout shown for `layout`: a phone's screen shows the list in place of the table, which needs
 * the room, unless the view's `tableNarrow` says how the table fits there.
 */
export function useShownLayout(layout: Layout, tableNarrow: unknown): Layout {
  const wide = useWide();
  return layout === "table" && !wide && readTableNarrow(tableNarrow) === "list" ? "list" : layout;
}

/**
 * What is loaded in the order of the view's sort. The server already sends it so, over every match;
 * this puts a note made here, or a sort just chosen whose notes are not back yet, in its place at
 * once, and orders a page that is a shared note's.
 */
function sortedBy(listed: Listed, stored: unknown): Listed {
  const sort = sortOfOption(stored);
  return sort ? { ...listed, rest: orderNotes(listed.rest, sort) } : listed;
}

/**
 * Notes in a layout, wherever they are shown: the main list, a view embedded in a note, a shared
 * note's page. Each layout is this one component in every place; a place only says how it differs
 * (`settings`), never keeps a copy of its own.
 */
export function NoteLayout({
  layout,
  listed: asListed,
  settings,
}: {
  layout: Layout;
  listed: Listed;
  settings: LayoutSettings;
}) {
  const shown = useShownLayout(layout, settings.options.get("tableNarrow"));
  const listed = sortedBy(asListed, settings.options.get("sort"));
  // A shared note's page says nothing of where a note lives; the tree shows it already.
  const named = settings.editable && shown !== "pages";
  const parents = useParentTitles(
    named ? parentsOf([...listed.top, ...listed.rest], settings.here) : [],
  );
  // A page shows the wait in its own chrome; a view in a note, which has none, in its own box.
  const inPage = usePageBusy(listed.stale);
  const phase = useLoadingPhase(listed.stale);
  // Always these two boxes, so a note list turning stale changes colour and moves nothing.
  const room = settings.fills && "flex min-h-0 flex-1 flex-col";
  return (
    <LayoutSettingsProvider value={settings}>
      <PropertyContextProvider>
        <ParentTitles value={parents}>
          <div
            data-slot="pad-notes-region"
            aria-busy={listed.stale}
            className={cn("relative", room)}
          >
            {/* No height, stuck to the top of the scroll area: seen over a long result, moves nothing. */}
            <div aria-hidden="true" className="sticky top-0 z-10 h-0">
              {!inPage && <LoadingBar phase={phase} className="top-0" />}
              {/* Over the notes, so it says what is going on and still takes no room. */}
              <LoadingBadge phase={phase} className="top-3" />
            </div>
            <div
              data-stale={listed.stale || undefined}
              className={cn("transition-opacity data-stale:opacity-75", room)}
            >
              {shown === "pages" ? (
                <PageTree listed={listed} />
              ) : shown === "board" ? (
                <NoteBoard listed={listed} />
              ) : shown === "sections" ? (
                <NoteSections listed={listed} />
              ) : shown === "table" ? (
                <Suspense fallback={<Loading shape="rows" code />}>
                  <NoteTable listed={listed} />
                </Suspense>
              ) : (
                <NoteList listed={listed} grid={shown === "grid"} />
              )}
            </div>
          </div>
        </ParentTitles>
      </PropertyContextProvider>
    </LayoutSettingsProvider>
  );
}
