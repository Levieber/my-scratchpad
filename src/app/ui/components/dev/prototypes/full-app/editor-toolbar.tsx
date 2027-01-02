import type { CSSProperties } from "react";

import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Select } from "@/shared/ui/components/controls/select";
import { PageToolbar } from "@/shared/ui/components/frame/page";

import type {
  AppCustomization,
  EditorFont,
  EditorMode,
  EditorPaper,
  EditorWidth,
  FullNote,
} from "./state";

export const PAPER_BG: Record<EditorPaper, CSSProperties | undefined> = {
  plain: undefined,
  lined: {
    backgroundImage:
      "repeating-linear-gradient(to bottom, transparent 0, transparent 27px, color-mix(in srgb, var(--border) 65%, transparent) 28px)",
  },
  grid: {
    backgroundImage:
      "radial-gradient(circle, color-mix(in srgb, var(--border) 95%, transparent) 1px, transparent 1px)",
    backgroundSize: "18px 18px",
  },
  ledger: {
    backgroundImage:
      "linear-gradient(to right, color-mix(in srgb, var(--success) 20%, transparent) 0, color-mix(in srgb, var(--success) 20%, transparent) 2px, transparent 2px)",
  },
};

export const FONT_CLASS: Record<EditorFont, string> = {
  sans: "font-sans",
  serif: "font-serif",
  mono: "font-mono",
};

export function EditorStyleToolbar({
  note,
  custom,
  showStyleBar,
  onSpaceChange,
  onStatusChange,
  onCustomChange,
}: {
  note: FullNote;
  custom: AppCustomization;
  showStyleBar: boolean;
  onSpaceChange: (space: FullNote["space"]) => void;
  onStatusChange: (status: FullNote["status"]) => void;
  onCustomChange: (patch: Partial<AppCustomization>) => void;
}) {
  return (
    <PageToolbar aria-label="Editor controls">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<EditorMode>
            aria-label="Editor mode"
            value={custom.editorMode}
            onValueChange={(editorMode) => onCustomChange({ editorMode })}
          >
            <SegmentedItem value="read">Read</SegmentedItem>
            <SegmentedItem value="write">Write</SegmentedItem>
            <SegmentedItem value="split">Split</SegmentedItem>
          </Segmented>
          <Select
            label="Notebook"
            value={note.space}
            options={[
              { value: "Money", label: "Money" },
              { value: "Autumn Release", label: "Autumn Release" },
              { value: "Household", label: "Household" },
              { value: "Reading & Ideas", label: "Reading & Ideas" },
            ]}
            onValueChange={(v) => onSpaceChange(v as FullNote["space"])}
          />
          <Select
            label="Status"
            value={note.status}
            options={[
              { value: "todo", label: "Status: To do" },
              { value: "doing", label: "Status: Doing" },
              { value: "review", label: "Status: Review" },
              { value: "done", label: "Status: Done" },
            ]}
            onValueChange={(v) => onStatusChange(v as FullNote["status"])}
          />
        </div>
        <span className="text-xs text-muted-foreground">Saved · {note.updated}</span>
      </div>

      {showStyleBar && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
          <Select
            label="Paper surface"
            value={custom.editorPaper}
            options={[
              { value: "plain", label: "Paper: Plain" },
              { value: "lined", label: "Paper: Lined" },
              { value: "grid", label: "Paper: Dot grid" },
              { value: "ledger", label: "Paper: Ledger margin" },
            ]}
            onValueChange={(v) => onCustomChange({ editorPaper: v as EditorPaper })}
          />
          <Select
            label="Page width"
            value={custom.editorWidth}
            options={[
              { value: "prose", label: "Width: Prose (760px)" },
              { value: "reading", label: "Width: Reading (960px)" },
              { value: "wide", label: "Width: Full canvas" },
            ]}
            onValueChange={(v) => onCustomChange({ editorWidth: v as EditorWidth })}
          />
          <Select
            label="Editor font"
            value={custom.editorFont}
            options={[
              { value: "sans", label: "Font: Sans" },
              { value: "serif", label: "Font: Serif" },
              { value: "mono", label: "Font: Mono" },
            ]}
            onValueChange={(v) => onCustomChange({ editorFont: v as EditorFont })}
          />
        </div>
      )}
    </PageToolbar>
  );
}
