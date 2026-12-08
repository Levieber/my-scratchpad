import { isLayout, LAYOUTS } from "@/shared/layouts";
import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { Hint } from "@/web/components/shell/hint";
import { useChooseLayout, useLayout } from "@/web/hooks/layout.hook";

/**
 * How the search in force is shown: every layout this app knows (shared/layouts.ts), as a radio
 * group (one tab stop, arrow keys inside).
 */
export function LayoutPicker() {
  const { layout } = useLayout();
  const choose = useChooseLayout();
  return (
    <SingleChoice
      aria-label="Layout"
      variant="outline"
      size="sm"
      spacing={0}
      className="flex-none"
      value={layout}
      onValueChange={(next) => {
        if (isLayout(next)) choose(next);
      }}
    >
      {LAYOUTS.map(({ key, label }) => (
        <Hint key={key} label={label}>
          <SingleChoiceItem value={key} aria-label={label} className="h-9 px-2.5">
            <LayoutIcon layout={key} />
          </SingleChoiceItem>
        </Hint>
      ))}
    </SingleChoice>
  );
}
