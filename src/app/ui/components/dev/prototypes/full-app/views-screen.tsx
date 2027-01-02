import { SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useState } from "react";

import type { LedgerEntry } from "@/app/ui/components/dev/prototypes/finances-data";
import {
  type CardFieldPrefs,
  CardPrefsPanel,
} from "@/app/ui/components/dev/prototypes/reimagined-gallery-parts";
import { ChipToggle } from "@/shared/ui/components/content/chip";
import { Button } from "@/shared/ui/components/controls/button";
import { SingleChoice } from "@/shared/ui/components/controls/choice";
import { Select } from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import { MoneyEmbeddedBody } from "./live-pages";
import type { FullNote, ViewLayout } from "./state";
import { BoardLayoutView, PagesLayoutView, SectionsLayoutView } from "./views-grouped";
import { ListLayoutView, NoteCardItem } from "./views-layouts";
import { TableLayoutView } from "./views-table";

const BASE_LAYOUTS: { value: ViewLayout; label: string }[] = [
  { value: "pages", label: "Pages" },
  { value: "list", label: "List" },
  { value: "grid", label: "Index grid" },
  { value: "masonry", label: "Masonry" },
  { value: "table", label: "Table" },
  { value: "board", label: "Board" },
  { value: "sections", label: "Sections" },
];

export function ViewsScreen({
  layout,
  spaceFilter,
  query,
  title,
  notes,
  ledger,
  onLayoutChange,
  onSpaceChange,
  onQueryChange,
  onMoveStatus,
  onOpenNote,
  onAddLedger,
  onAdvanceLedger,
}: {
  layout: ViewLayout;
  spaceFilter: string;
  query: string;
  title: string;
  notes: readonly FullNote[];
  ledger: readonly LedgerEntry[];
  onLayoutChange: (next: ViewLayout) => void;
  onSpaceChange: (space: string) => void;
  onQueryChange: (q: string) => void;
  onMoveStatus: (id: string, status: FullNote["status"]) => void;
  onOpenNote: (id: string) => void;
  onAddLedger: (entry: Omit<LedgerEntry, "id">) => void;
  onAdvanceLedger: (id: string) => void;
}) {
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<CardFieldPrefs>({
    showPreview: true,
    showVisual: true,
    showChecklist: true,
    showTags: true,
    showAuthor: true,
    showSpace: true,
    props: ["amount", "due"],
    compact: false,
  });

  const isMoney = spaceFilter === "Money";
  const layoutItems = isMoney
    ? [{ value: "dashboard" as const, label: "Dashboard" }, ...BASE_LAYOUTS]
    : BASE_LAYOUTS;
  const activeLayout: ViewLayout = layout === "dashboard" && !isMoney ? "pages" : layout;

  const needle = query.trim().toLowerCase();
  const filtered = notes.filter((n) => {
    if (spaceFilter !== "all" && n.space !== spaceFilter) return false;
    if (!needle) return true;
    return (
      n.title.toLowerCase().includes(needle) ||
      n.body.toLowerCase().includes(needle) ||
      n.space.toLowerCase().includes(needle) ||
      n.tags.some((tag) => tag.toLowerCase().includes(needle))
    );
  });

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={<RailToggle />}
          title={title}
          actions={
            activeLayout === "dashboard"
              ? []
              : [
                  {
                    value: "prefs",
                    label: showPrefs ? "Hide fields" : "Card fields",
                    short: "Fields",
                    icon: <SlidersHorizontalIcon />,
                  },
                ]
          }
          onAction={() => setShowPrefs((v) => !v)}
        />
      }
      toolbar={
        <PageToolbar aria-label="Notebook layout and filter">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SingleChoice<ViewLayout>
              aria-label="Note layout"
              value={activeLayout}
              onValueChange={onLayoutChange}
              spacing={1}
              className="flex-wrap"
            >
              {layoutItems.map((item) => (
                <ChipToggle key={item.value} value={item.value}>
                  {item.label}
                </ChipToggle>
              ))}
            </SingleChoice>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <Input
                  aria-label="Filter notes"
                  className="h-9 w-44 max-w-full bg-card"
                  value={query}
                  onValueChange={onQueryChange}
                  placeholder="Filter (#tag, text)…"
                />
                {query && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Clear filter"
                    onClick={() => onQueryChange("")}
                  >
                    <XIcon />
                  </Button>
                )}
              </div>
              <Select
                label="Notebook filter"
                value={spaceFilter}
                options={[
                  { value: "all", label: "All notebooks" },
                  { value: "Money", label: "Money" },
                  { value: "Autumn Release", label: "Autumn Release" },
                  { value: "Household", label: "Household" },
                  { value: "Reading & Ideas", label: "Reading & Ideas" },
                ]}
                onValueChange={onSpaceChange}
              />
            </div>
          </div>
        </PageToolbar>
      }
    >
      {showPrefs && activeLayout !== "dashboard" && (
        <CardPrefsPanel prefs={prefs} onChange={setPrefs} />
      )}

      {activeLayout === "dashboard" && isMoney ? (
        <MoneyEmbeddedBody
          entries={ledger}
          onAddEntry={onAddLedger}
          onAdvanceStatus={onAdvanceLedger}
          onOpenDashboardNote={() => onOpenNote("n-finances")}
        />
      ) : filtered.length === 0 ? (
        <ListMessage className="p-0">No notes match this filter.</ListMessage>
      ) : activeLayout === "list" ? (
        <ListLayoutView notes={filtered} prefs={prefs} onOpen={onOpenNote} />
      ) : activeLayout === "grid" ? (
        <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((n) => (
            <NoteCardItem key={n.id} note={n} prefs={prefs} masonry={false} onOpen={onOpenNote} />
          ))}
        </div>
      ) : activeLayout === "masonry" ? (
        <div className="columns-1 gap-3 sm:columns-2 lg:columns-3 xl:columns-4">
          {filtered.map((n) => (
            <NoteCardItem key={n.id} note={n} prefs={prefs} masonry onOpen={onOpenNote} />
          ))}
        </div>
      ) : activeLayout === "table" ? (
        <TableLayoutView notes={filtered} onOpen={onOpenNote} />
      ) : activeLayout === "board" ? (
        <BoardLayoutView
          notes={filtered}
          prefs={prefs}
          onOpen={onOpenNote}
          onMoveStatus={onMoveStatus}
        />
      ) : activeLayout === "sections" ? (
        <SectionsLayoutView notes={filtered} onOpen={onOpenNote} />
      ) : (
        <PagesLayoutView notes={filtered} onOpen={onOpenNote} />
      )}
    </Page>
  );
}
