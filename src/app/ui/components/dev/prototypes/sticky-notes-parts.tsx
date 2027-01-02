import { ArrowUpRightIcon, FileTextIcon, PaletteIcon, PinOffIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Textarea } from "@/shared/ui/components/controls/text-input";
import { cn } from "@/shared/ui/helpers/utils";

import type { SamplePin } from "./stationery-pins-data";
import { COVER_LABELS, MAX_PINS, STICKY_TINT } from "./stationery-tokens";

export type StickyModel = "look" | "kind";
export type StickyItem = SamplePin & { quickText: string };

export function StickyReplacePanel({
  pendingTitle,
  items,
  onReplace,
  onCancel,
}: {
  pendingTitle: string;
  items: readonly StickyItem[];
  onReplace: (dropId: string) => void;
  onCancel: () => void;
}) {
  return (
    <div
      data-slot="pad-sticky-replace"
      className="flex flex-col gap-2.5 rounded-lg border border-warning/40 bg-warning/8 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          Pin tray is full ({MAX_PINS}/{MAX_PINS}) — swap one for “{pendingTitle}”
        </p>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant="outline"
            className="h-auto justify-between gap-2 bg-card py-1.5 text-left"
            onClick={() => onReplace(item.id)}
          >
            <span className="min-w-0 truncate">{item.title}</span>
            <span className="flex-none text-xs text-muted-foreground">Swap</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

export function StickyCard({
  item,
  model,
  editing,
  onStartEdit,
  onStopEdit,
  onTextChange,
  onCycleTint,
  onRemove,
}: {
  item: StickyItem;
  model: StickyModel;
  editing: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onTextChange: (next: string) => void;
  onCycleTint: () => void;
  onRemove: () => void;
}) {
  return (
    <ClickableCard
      render={<li />}
      className={cn("min-h-40 min-w-0 gap-2 border-t-4 p-3", STICKY_TINT[item.tint])}
    >
      {model === "look" ? (
        <>
          <div className="flex items-start justify-between gap-1.5">
            <CoverButton onClick={() => toast(`Opens full note “${item.title}”`)}>
              <span className="line-clamp-2 text-sm">{item.title}</span>
            </CoverButton>
            {item.isLongNote && (
              <MetaBadge variant="muted" className="relative z-10 flex-none">
                Full note
              </MetaBadge>
            )}
          </div>
          <p className="line-clamp-3 text-caption text-muted-foreground wrap-anywhere">
            {item.excerpt}
          </p>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 border-t border-border/70 pt-2 text-xs text-muted-foreground">
            <span className="truncate">{item.space ?? "Loose note"}</span>
            <div className="relative z-10 flex items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                className="px-2"
                aria-label={`Change tint for ${item.title}`}
                onClick={onCycleTint}
              >
                <PaletteIcon />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="px-2"
                aria-label={`Unpin ${item.title}`}
                onClick={onRemove}
              >
                <PinOffIcon />
              </Button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
            <span className="font-mono text-label uppercase">{COVER_LABELS[item.tint]} sticky</span>
            <span className="tabular-nums">{item.updated}</span>
          </div>
          {editing ? (
            <Textarea
              aria-label={`Edit sticky ${item.title}`}
              rows={3}
              className="relative z-10 bg-card"
              value={item.quickText}
              onValueChange={onTextChange}
              onBlur={onStopEdit}
            />
          ) : (
            <button
              type="button"
              className="min-h-16 flex-1 rounded-sm text-left text-sm whitespace-pre-wrap wrap-anywhere text-foreground focus-ring"
              onClick={onStartEdit}
            >
              {item.quickText}
            </button>
          )}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-1 border-t border-border/70 pt-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => toast(`Promoted “${item.title}” to a full note`)}
            >
              <FileTextIcon />
              Promote
              <ArrowUpRightIcon />
            </Button>
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                className="px-2"
                aria-label={`Change tint for ${item.title}`}
                onClick={onCycleTint}
              >
                <PaletteIcon />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="px-2"
                aria-label={`Peel off ${item.title}`}
                onClick={onRemove}
              >
                <Trash2Icon />
              </Button>
            </div>
          </div>
        </>
      )}
    </ClickableCard>
  );
}
