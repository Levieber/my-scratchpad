import { Undo2Icon } from "lucide-react";

import { isLayout, LAYOUTS } from "@/shared/layouts";
import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { Hint } from "@/web/components/shell/hint";
import { QuietButton } from "@/web/components/shell/quiet";
import { useChooseLayout, useLayout } from "@/web/hooks/layout.hook";
import { cn } from "@/web/lib/utils";

const labelOf = (key: string) => LAYOUTS.find((l) => l.key === key)?.label ?? key;

/**
 * How the search in force is shown on this device: every layout this app knows
 * (shared/layouts.ts), as a segmented track of icons (one tab stop, arrow keys inside). A view's
 * own layout keeps a dot, and while this device shows another, "The view's: …" goes back to it.
 * The view's own is changed from its menu, for every device.
 */
export function LayoutPicker({ className }: { className?: string }) {
  const { layout, own } = useLayout();
  const choose = useChooseLayout();
  return (
    <div className={cn("flex flex-wrap items-center justify-end gap-1.5", className)}>
      {own && own !== layout && (
        <QuietButton onClick={() => choose(own)}>
          <Undo2Icon />
          The view's: {labelOf(own)}
        </QuietButton>
      )}
      <Segmented
        aria-label="Layout"
        value={layout}
        onValueChange={(next) => {
          if (isLayout(next)) choose(next);
        }}
      >
        {LAYOUTS.map(({ key, label }) => {
          const name = key === own ? `${label} (the view's)` : label;
          return (
            <Hint key={key} label={name}>
              <SegmentedItem value={key} aria-label={name} mark={key === own} className="px-2">
                <LayoutIcon layout={key} />
              </SegmentedItem>
            </Hint>
          );
        })}
      </Segmented>
    </div>
  );
}
