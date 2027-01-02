import { ArrowDownIcon, ArrowUpIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";

import { Button } from "@/shared/ui/components/controls/button";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";

import type {
  DeskStickiesStyle,
  DeskWidgetConfig,
  DeskWidgetId,
  NotebookDisplayOpts,
} from "./reimagined-data";

export function DeskCustomizerPanel({
  widgets,
  notebooks,
  stickiesStyle,
  onToggleWidget,
  onMoveWidget,
  onNotebooksChange,
  onStickiesStyleChange,
  onClose,
}: {
  widgets: readonly DeskWidgetConfig[];
  notebooks: NotebookDisplayOpts;
  stickiesStyle: DeskStickiesStyle;
  onToggleWidget: (id: DeskWidgetId, enabled: boolean) => void;
  onMoveWidget: (id: DeskWidgetId, delta: -1 | 1) => void;
  onNotebooksChange: (next: NotebookDisplayOpts) => void;
  onStickiesStyleChange: (next: DeskStickiesStyle) => void;
  onClose: () => void;
}) {
  return (
    <section
      data-slot="pad-desk-customizer"
      aria-label="Customize Desk dashboard"
      className="flex flex-col gap-3.5 rounded-lg border border-primary/35 bg-card p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontalIcon aria-hidden="true" className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">
            Customize Desk (synced per workspace & person in #198)
          </h2>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          <XIcon />
          Done
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            Sections & order — turn on only what you want on Home
          </p>
          <ul className="flex flex-col gap-1.5">
            {widgets.map((w, idx) => (
              <li
                key={w.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5"
              >
                <Checkbox
                  value={w.enabled}
                  onValueChange={(checked) => onToggleWidget(w.id, checked)}
                  label={w.label}
                  fieldClassName="min-w-0 flex-1"
                  labelClassName="cursor-pointer truncate"
                />
                <div className="flex flex-none items-center gap-0.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="px-1.5"
                    disabled={idx === 0}
                    aria-label={`Move ${w.label} up`}
                    onClick={() => onMoveWidget(w.id, -1)}
                  >
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="px-1.5"
                    disabled={idx === widgets.length - 1}
                    aria-label={`Move ${w.label} down`}
                    onClick={() => onMoveWidget(w.id, 1)}
                  >
                    <ArrowDownIcon />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">Notebook shelf cards</p>
            <Segmented<"spine" | "band">
              aria-label="Notebook cover look"
              value={notebooks.coverStyle}
              onValueChange={(coverStyle) => onNotebooksChange({ ...notebooks, coverStyle })}
            >
              <SegmentedItem value="spine">Subtle spine</SegmentedItem>
              <SegmentedItem value="band">Cover band</SegmentedItem>
            </Segmented>
            <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
              <Checkbox
                value={notebooks.showMetric}
                onValueChange={(v) => onNotebooksChange({ ...notebooks, showMetric: v })}
                label="Live metric"
              />
              <Checkbox
                value={notebooks.showChecklist}
                onValueChange={(v) => onNotebooksChange({ ...notebooks, showChecklist: v })}
                label="Checklist"
              />
              <Checkbox
                value={notebooks.showAgent}
                onValueChange={(v) => onNotebooksChange({ ...notebooks, showAgent: v })}
                label="Agent edits"
              />
              <Checkbox
                value={notebooks.showPaper}
                onValueChange={(v) => onNotebooksChange({ ...notebooks, showPaper: v })}
                label="Paper badge"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <p className="text-xs font-medium text-muted-foreground">
              Active Desk (working set — replaces Pins in Table/Board)
            </p>
            <Segmented<DeskStickiesStyle>
              aria-label="Active Desk card layout"
              value={stickiesStyle}
              onValueChange={onStickiesStyleChange}
            >
              <SegmentedItem value="masonry">Masonry</SegmentedItem>
              <SegmentedItem value="grid">Equal grid</SegmentedItem>
              <SegmentedItem value="rows">Rows</SegmentedItem>
            </Segmented>
          </div>
        </div>
      </div>
    </section>
  );
}
