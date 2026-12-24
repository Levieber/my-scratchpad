import { lazy, Suspense } from "react";

import type { Listed } from "@/app/ui/hooks/listed.hook";
import { NoteList } from "@/modules/notes/ui/components/note-list";
import { PageTree } from "@/modules/notes/ui/components/page-tree";
import { ParentTitles } from "@/modules/notes/ui/components/parent-page";
import { parentsOf } from "@/modules/notes/ui/helpers/listing";
import { useParentTitles } from "@/modules/notes/ui/hooks/pages.hook";
import { PropertyContextProvider } from "@/modules/properties/ui/components/property-context";
import { type Layout, readTableNarrow } from "@/modules/views/domain/layouts";
import { orderNotes, sortOfOption } from "@/modules/views/domain/sorting";
import {
  type LayoutSettings,
  LayoutSettingsProvider,
} from "@/modules/views/ui/components/layout-settings";
import { NoteBoard } from "@/modules/views/ui/components/note-board";
import { NoteSections } from "@/modules/views/ui/components/note-sections";
import {
  BusyBadge,
  BusyBar,
  BusyDim,
  BusyScope,
  busyAttrs,
} from "@/shared/ui/components/messages/busy";
import { Loading } from "@/shared/ui/components/messages/loading";
import { usePageBusy } from "@/shared/ui/components/messages/loading-bar";
import { cn } from "@/shared/ui/helpers/utils";
import { useWide } from "@/shared/ui/hooks/wide.hook";

// TanStack Table comes with the table alone: a chunk of its own, loaded when it is first shown.
const NoteTable = lazy(() =>
  import("@/modules/views/ui/components/note-table").then((m) => ({ default: m.NoteTable })),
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
  // Always these two boxes, so a note list turning stale changes colour and moves nothing.
  const room = settings.fills && "flex min-h-0 flex-1 flex-col";
  return (
    <LayoutSettingsProvider value={settings}>
      <PropertyContextProvider>
        <ParentTitles value={parents}>
          <BusyScope busy={listed.stale}>
            <div
              data-slot="pad-notes-region"
              {...busyAttrs(listed.stale)}
              className={cn("relative", room)}
            >
              {/* No height, stuck to the top of the scroll area: seen over a long result, moves nothing. */}
              <div aria-hidden="true" className="sticky top-0 z-10 h-0">
                {!inPage && <BusyBar />}
                {/* Over the notes, so it says what is going on and still takes no room. */}
                <BusyBadge />
              </div>
              <BusyDim className={room || undefined}>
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
              </BusyDim>
            </div>
          </BusyScope>
        </ParentTitles>
      </PropertyContextProvider>
    </LayoutSettingsProvider>
  );
}
