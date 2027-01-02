import { KanbanIcon, LayoutGridIcon, ListIcon, PinIcon, PinOffIcon, TableIcon } from "lucide-react";
import { toast } from "sonner";

import { ChipButton } from "@/shared/ui/components/content/chip";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { Button } from "@/shared/ui/components/controls/button";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { cn } from "@/shared/ui/helpers/utils";

import type { DeskStickiesStyle } from "./reimagined-data";
import type { SamplePin, SampleRecentNote, SampleView } from "./stationery-pins-data";
import { COVER_SPINE, STICKY_TINT } from "./stationery-tokens";

const VIEW_ICON = {
  table: TableIcon,
  board: KanbanIcon,
  grid: LayoutGridIcon,
  list: ListIcon,
} as const;

export function DeskActiveWidget({
  items,
  style,
  onRemove,
}: {
  items: readonly SamplePin[];
  style: DeskStickiesStyle;
  onRemove: (id: string) => void;
}) {
  return (
    <PageSection
      id="desk-active"
      title={`Active Desk (${items.length})`}
      description="Your working set lives here — Spaces never consume it, and Table & Board layouts stay clean."
    >
      {items.length === 0 ? (
        <ListMessage className="p-0">Nothing on your desk right now.</ListMessage>
      ) : style === "rows" ? (
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <Row
              key={item.id}
              className={cn(
                "relative flex items-center justify-between gap-2 border-l-3 p-2.5",
                COVER_SPINE[item.tint],
              )}
            >
              <CoverButton onClick={() => toast(`Opens “${item.title}”`)}>
                <span className="line-clamp-1">{item.title}</span>
              </CoverButton>
              <div className="relative z-10 flex items-center gap-1.5">
                {item.space && <MetaBadge variant="muted">{item.space}</MetaBadge>}
                <Button
                  size="sm"
                  variant="ghost"
                  className="px-2"
                  aria-label={`Remove ${item.title} from Desk`}
                  onClick={() => onRemove(item.id)}
                >
                  <PinOffIcon />
                </Button>
              </div>
            </Row>
          ))}
        </ul>
      ) : (
        <div
          className={cn(
            style === "masonry"
              ? "columns-1 gap-3 sm:columns-2 lg:columns-4"
              : "grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-4",
          )}
        >
          {items.map((item) => (
            <ClickableCard
              key={item.id}
              className={cn(
                "min-w-0 gap-1.5 border-t-4 p-3",
                STICKY_TINT[item.tint],
                style === "masonry" && "mb-3 break-inside-avoid",
              )}
            >
              <div className="flex items-start justify-between gap-1.5">
                <CoverButton onClick={() => toast(`Opens “${item.title}”`)}>
                  <span className="text-sm">{item.title}</span>
                </CoverButton>
                <Button
                  size="sm"
                  variant="ghost"
                  className="relative z-10 flex-none px-1.5"
                  aria-label={`Remove ${item.title} from Desk`}
                  onClick={() => onRemove(item.id)}
                >
                  <PinOffIcon />
                </Button>
              </div>
              <p className="text-caption text-muted-foreground wrap-anywhere">{item.excerpt}</p>
              <div className="mt-auto flex items-center justify-between gap-1 pt-1.5 text-xs text-muted-foreground">
                <span className="truncate">{item.space ?? "Loose"}</span>
                <span className="tabular-nums">{item.updated}</span>
              </div>
            </ClickableCard>
          ))}
        </div>
      )}
    </PageSection>
  );
}

export function DeskViewsWidget({ views }: { views: readonly SampleView[] }) {
  return (
    <PageSection id="desk-views" title="Saved views">
      {views.length === 0 ? (
        <ListMessage className="p-0">No saved views yet.</ListMessage>
      ) : (
        <div className="flex flex-wrap gap-2">
          <ChipButton onClick={() => toast("Opens All notes")}>
            <ListIcon aria-hidden="true" className="size-3.5" />
            All notes
          </ChipButton>
          {views.map((view) => {
            const Icon = VIEW_ICON[view.layout];
            return (
              <ChipButton key={view.id} onClick={() => toast(`Opens view “${view.name}”`)}>
                <Icon aria-hidden="true" className="size-3.5" />
                {view.name}
                <span className="text-muted-foreground tabular-nums">{view.count}</span>
              </ChipButton>
            );
          })}
        </div>
      )}
    </PageSection>
  );
}

export function DeskRecentWidget({
  recent,
  onAddToDesk,
}: {
  recent: readonly SampleRecentNote[];
  onAddToDesk: (title: string) => void;
}) {
  return (
    <PageSection id="desk-recent" title="Recent notes">
      {recent.length === 0 ? (
        <ListMessage className="p-0">No notes yet.</ListMessage>
      ) : (
        <ul className="flex flex-col gap-1">
          {recent.map((note) => (
            <Row
              key={note.id}
              className="relative flex flex-wrap items-center justify-between gap-2 p-2.5"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <CoverButton onClick={() => toast(`Opens “${note.title}”`)}>
                  <span className="line-clamp-1">{note.title}</span>
                </CoverButton>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {note.space && <MetaBadge variant="muted">{note.space}</MetaBadge>}
                  {note.author !== "You" && (
                    <MetaBadge variant="secondary">{note.author}</MetaBadge>
                  )}
                  {note.progress && (
                    <span className="tabular-nums">
                      {note.progress.done}/{note.progress.total} tasks
                    </span>
                  )}
                  <span className="tabular-nums">{note.updated}</span>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="relative z-10 flex-none"
                onClick={() => onAddToDesk(note.title)}
              >
                <PinIcon />
                Keep on Desk
              </Button>
            </Row>
          ))}
        </ul>
      )}
    </PageSection>
  );
}
