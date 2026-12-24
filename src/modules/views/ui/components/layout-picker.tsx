import { Undo2Icon } from "lucide-react";

import { isLayout, LAYOUTS, type Layout } from "@/modules/views/domain/layouts";
import { LayoutIcon } from "@/modules/views/ui/components/layout-icon";
import { useChooseLayout, useLayout } from "@/modules/views/ui/hooks/layout.hook";
import { QuietButton } from "@/shared/ui/components/content/quiet";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

const labelOf = (key: Layout) => t.views.layouts[key];

/**
 * How the search in force is shown on this device: every layout this app knows
 * (views/domain/layouts.ts), as a segmented track of icons (one tab stop, arrow keys inside). A view's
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
          {t.views.theViews(labelOf(own))}
        </QuietButton>
      )}
      <Segmented
        aria-label={t.views.layout}
        value={layout}
        onValueChange={(next) => {
          if (isLayout(next)) choose(next);
        }}
      >
        {LAYOUTS.map(({ key }) => {
          const label = labelOf(key);
          const name = key === own ? t.views.ofTheView(label) : label;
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
