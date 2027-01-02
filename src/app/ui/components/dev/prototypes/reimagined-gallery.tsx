import {
  KanbanIcon,
  LayoutGridIcon,
  LayoutPanelTopIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/shared/ui/components/content/badge";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Page, PageHeader, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import { GALLERY_CARDS } from "./reimagined-data";
import { type CardFieldPrefs, CardPrefsPanel, GalleryCardTile } from "./reimagined-gallery-parts";
import type { PrototypeProps } from "./starter";

type GalleryLayout = "masonry" | "index-grid" | "board";

const STATUS_COLS = [
  { key: "todo", label: "To do" },
  { key: "doing", label: "Doing" },
  { key: "review", label: "Review" },
  { key: "done", label: "Done" },
] as const;

/**
 * Reimagined Views prototype: Pinterest-style variable-height Masonry alongside Equal Index Grid
 * and clean Board (zero broken pinned rows), with full user control over displayed card fields
 * and properties.
 */
export function ReimaginedGalleryPrototype({ bare = false, state = "masonry" }: PrototypeProps) {
  const isEmpty = state === "empty";
  const initialLayout: GalleryLayout =
    state === "index-grid" || state === "board" ? state : "masonry";

  const [layout, setLayout] = useState<GalleryLayout>(initialLayout);
  const [showPrefs, setShowPrefs] = useState(true);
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

  const cards = isEmpty ? [] : GALLERY_CARDS;

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Notes & Views"
          actions={[
            {
              value: "prefs",
              label: showPrefs ? "Hide card fields" : "Customize cards",
              short: "Fields",
              icon: <SlidersHorizontalIcon />,
            },
          ]}
          onAction={() => setShowPrefs((open) => !open)}
        />
      }
      toolbar={
        <PageToolbar aria-label="View layout">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented<GalleryLayout>
              aria-label="Gallery layout"
              value={layout}
              onValueChange={setLayout}
            >
              <SegmentedItem value="masonry">
                <LayoutPanelTopIcon aria-hidden="true" className="mr-1 inline size-3.5" />
                Masonry
              </SegmentedItem>
              <SegmentedItem value="index-grid">
                <LayoutGridIcon aria-hidden="true" className="mr-1 inline size-3.5" />
                Index grid
              </SegmentedItem>
              <SegmentedItem value="board">
                <KanbanIcon aria-hidden="true" className="mr-1 inline size-3.5" />
                Board
              </SegmentedItem>
            </Segmented>
            <span className="text-xs text-muted-foreground">
              {layout === "masonry"
                ? "Pinterest-style packing: short notes stay short, checklists & swatches breathe"
                : layout === "board"
                  ? "Clean columns — Desk items never break Board grouping or Table sorting"
                  : "Equal-height index cards with your chosen properties"}
            </span>
          </div>
        </PageToolbar>
      }
    >
      {showPrefs && <CardPrefsPanel prefs={prefs} onChange={setPrefs} />}

      {cards.length === 0 ? (
        <ListMessage className="p-0">No notes in this view yet.</ListMessage>
      ) : layout === "masonry" ? (
        <div
          data-slot="pad-masonry"
          className="columns-1 gap-3 sm:columns-2 lg:columns-3 xl:columns-4"
        >
          {cards.map((card) => (
            <GalleryCardTile key={card.id} card={card} prefs={prefs} masonry />
          ))}
        </div>
      ) : layout === "index-grid" ? (
        <div
          data-slot="pad-index-grid"
          className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {cards.map((card) => (
            <GalleryCardTile key={card.id} card={card} prefs={prefs} masonry={false} />
          ))}
        </div>
      ) : (
        <div
          data-slot="pad-clean-board"
          className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-4"
        >
          {STATUS_COLS.map((col) => {
            const colCards = cards.filter((c) => c.status === col.key);
            return (
              <section
                key={col.key}
                aria-label={col.label}
                className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border bg-muted/45 p-2.5"
              >
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="truncate text-sm font-semibold">{col.label}</h2>
                  <Badge variant="secondary">{colCards.length}</Badge>
                </div>
                <div className="flex flex-col gap-2.5">
                  {colCards.map((card) => (
                    <GalleryCardTile key={card.id} card={card} prefs={prefs} masonry={false} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}
