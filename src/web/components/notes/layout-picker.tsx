import { isLayout, LAYOUTS } from "@/shared/layouts";
import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { Hint } from "@/web/components/shell/hint";
import { useChooseLayout, useLayout } from "@/web/hooks/layout.hook";

/**
 * How the search in force is shown: every layout this app knows (shared/layouts.ts), as a
 * segmented track of icons (one tab stop, arrow keys inside).
 */
export function LayoutPicker({ className }: { className?: string }) {
  const { layout } = useLayout();
  const choose = useChooseLayout();
  return (
    <Segmented
      aria-label="Layout"
      className={className}
      value={layout}
      onValueChange={(next) => {
        if (isLayout(next)) choose(next);
      }}
    >
      {LAYOUTS.map(({ key, label }) => (
        <Hint key={key} label={label}>
          <SegmentedItem value={key} aria-label={label} className="px-2">
            <LayoutIcon layout={key} />
          </SegmentedItem>
        </Hint>
      ))}
    </Segmented>
  );
}
