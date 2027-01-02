import { PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";

import {
  type CardFieldPrefs,
  CardPrefsPanel,
} from "@/app/ui/components/dev/prototypes/reimagined-gallery-parts";
import { ChipToggle } from "@/shared/ui/components/content/chip";
import { SingleChoice } from "@/shared/ui/components/controls/choice";
import { Select } from "@/shared/ui/components/controls/select";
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
  title,
  notes,
  onLayoutChange,
  onSpaceChange,
  onOpenNote,
  onNewNote,
}: {
  layout: ViewLayout;
  spaceFilter: string;
  title: string;
  notes: readonly FullNote[];
  onLayoutChange: (next: ViewLayout) => void;
  onSpaceChange: (space: string) => void;
  onOpenNote: (id: string) => void;
  onNewNote: () => void;
}) {
  const [showPrefs, setShowPrefs] = useState(layout === "masonry" || layout === "grid");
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

  const filtered = spaceFilter === "all" ? notes : notes.filter((n) => n.space === spaceFilter);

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
              label: showPrefs ? "Hide card fields" : "Customize fields",
              short: "Fields",
              icon: <SlidersHorizontalIcon />,
            },
            { value: "new", label: "New note", short: "New", icon: <PlusIcon />, primary: true },
          ]}
          onAction={(a) => (a === "prefs" ? setShowPrefs((v) => !v) : onNewNote())}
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
        </PageToolbar>
      }
    >
      {showPrefs && <CardPrefsPanel prefs={prefs} onChange={setPrefs} />}

      {filtered.length === 0 ? (
        <ListMessage className="p-0">No notes match this notebook filter.</ListMessage>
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
        <BoardLayoutView notes={filtered} prefs={prefs} onOpen={onOpenNote} />
      ) : layout === "sections" ? (
        <SectionsLayoutView notes={filtered} onOpen={onOpenNote} />
      ) : (
        <PagesLayoutView notes={filtered} onOpen={onOpenNote} />
      )}
    </Page>
  );
}
