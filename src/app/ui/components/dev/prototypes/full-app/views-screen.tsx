import { PlusIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useState } from "react";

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

import type { FullNote, ViewLayout } from "./state";
import { BoardLayoutView, PagesLayoutView, SectionsLayoutView } from "./views-grouped";
import { ListLayoutView, NoteCardItem } from "./views-layouts";
import { TableLayoutView } from "./views-table";

const LAYOUT_ITEMS: { value: ViewLayout; label: string }[] = [
  { value: "list", label: "List" },
  { value: "grid", label: "Index grid" },
  { value: "masonry", label: "Masonry" },
  { value: "table", label: "Table" },
  { value: "board", label: "Board" },
  { value: "sections", label: "Sections" },
  { value: "pages", label: "Pages" },
];

export function ViewsScreen({
  layout,
  spaceFilter,
  query,
  title,
  notes,
  onLayoutChange,
  onSpaceChange,
  onQueryChange,
  onMoveStatus,
  onOpenNote,
  onNewNote,
}: {
  layout: ViewLayout;
  spaceFilter: string;
  query: string;
  title: string;
  notes: readonly FullNote[];
  onLayoutChange: (next: ViewLayout) => void;
  onSpaceChange: (space: string) => void;
  onQueryChange: (q: string) => void;
  onMoveStatus: (id: string, status: FullNote["status"]) => void;
  onOpenNote: (id: string) => void;
  onNewNote: (space?: string) => void;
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
          actions={[
            {
              value: "prefs",
              label: showPrefs ? "Hide fields" : "Card fields",
              short: "Fields",
              icon: <SlidersHorizontalIcon />,
            },
            { value: "new", label: "New note", short: "New", icon: <PlusIcon />, primary: true },
          ]}
          onAction={(a) =>
            a === "prefs"
              ? setShowPrefs((v) => !v)
              : onNewNote(spaceFilter === "all" ? undefined : spaceFilter)
          }
        />
      }
      toolbar={
        <PageToolbar aria-label="Layout and notebook filter">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SingleChoice<ViewLayout>
              aria-label="Note layout"
              value={layout}
              onValueChange={onLayoutChange}
              spacing={1}
              className="flex-wrap"
            >
              {LAYOUT_ITEMS.map((item) => (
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
                  placeholder="Filter…"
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
      {showPrefs && <CardPrefsPanel prefs={prefs} onChange={setPrefs} />}

      {filtered.length === 0 ? (
        <ListMessage className="p-0">No notes match this filter.</ListMessage>
      ) : layout === "list" ? (
        <ListLayoutView notes={filtered} prefs={prefs} onOpen={onOpenNote} />
      ) : layout === "grid" ? (
        <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((n) => (
            <NoteCardItem key={n.id} note={n} prefs={prefs} masonry={false} onOpen={onOpenNote} />
          ))}
        </div>
      ) : layout === "masonry" ? (
        <div className="columns-1 gap-3 sm:columns-2 lg:columns-3 xl:columns-4">
          {filtered.map((n) => (
            <NoteCardItem key={n.id} note={n} prefs={prefs} masonry onOpen={onOpenNote} />
          ))}
        </div>
      ) : layout === "table" ? (
        <TableLayoutView notes={filtered} onOpen={onOpenNote} />
      ) : layout === "board" ? (
        <BoardLayoutView
          notes={filtered}
          prefs={prefs}
          onOpen={onOpenNote}
          onMoveStatus={onMoveStatus}
        />
      ) : layout === "sections" ? (
        <SectionsLayoutView notes={filtered} onOpen={onOpenNote} />
      ) : (
        <PagesLayoutView notes={filtered} onOpen={onOpenNote} />
      )}
    </Page>
  );
}
