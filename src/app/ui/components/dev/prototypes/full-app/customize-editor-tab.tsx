import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { PageSection } from "@/shared/ui/components/frame/page";

import type { AppCustomization, EditorFont, EditorMode, EditorPaper, EditorWidth } from "./state";

export function CustomizeEditorTab({
  custom,
  onChange,
}: {
  custom: AppCustomization;
  onChange: (patch: Partial<AppCustomization>) => void;
}) {
  return (
    <PageSection id="cust-editor" title="Default Note Editor feel">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Paper:</span>
          <Segmented<EditorPaper>
            aria-label="Editor paper"
            value={custom.editorPaper}
            onValueChange={(editorPaper) => onChange({ editorPaper })}
          >
            <SegmentedItem value="plain">Plain</SegmentedItem>
            <SegmentedItem value="lined">Lined</SegmentedItem>
            <SegmentedItem value="grid">Dot grid</SegmentedItem>
            <SegmentedItem value="ledger">Ledger</SegmentedItem>
          </Segmented>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Width:</span>
          <Segmented<EditorWidth>
            aria-label="Editor width"
            value={custom.editorWidth}
            onValueChange={(editorWidth) => onChange({ editorWidth })}
          >
            <SegmentedItem value="prose">Prose</SegmentedItem>
            <SegmentedItem value="reading">Reading</SegmentedItem>
            <SegmentedItem value="wide">Full canvas</SegmentedItem>
          </Segmented>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Font & Mode:</span>
          <Segmented<EditorFont>
            aria-label="Editor font"
            value={custom.editorFont}
            onValueChange={(editorFont) => onChange({ editorFont })}
          >
            <SegmentedItem value="sans">Sans</SegmentedItem>
            <SegmentedItem value="serif">Serif</SegmentedItem>
            <SegmentedItem value="mono">Mono</SegmentedItem>
          </Segmented>
          <Segmented<EditorMode>
            aria-label="Editor default mode"
            value={custom.editorMode}
            onValueChange={(editorMode) => onChange({ editorMode })}
          >
            <SegmentedItem value="read">Read</SegmentedItem>
            <SegmentedItem value="write">Write</SegmentedItem>
            <SegmentedItem value="split">Split</SegmentedItem>
          </Segmented>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-3">
          <Checkbox
            value={custom.editorShowTags}
            onValueChange={(editorShowTags) => onChange({ editorShowTags })}
            label="Show tags bar"
          />
          <Checkbox
            value={custom.editorShowProps}
            onValueChange={(editorShowProps) => onChange({ editorShowProps })}
            label="Show properties"
          />
          <Checkbox
            value={custom.editorShowLinks}
            onValueChange={(editorShowLinks) => onChange({ editorShowLinks })}
            label="Show backlinks footer"
          />
        </div>
      </div>
    </PageSection>
  );
}
