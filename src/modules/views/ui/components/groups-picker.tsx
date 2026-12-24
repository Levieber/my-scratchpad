import type { Layout } from "@/modules/views/domain/layouts";
import { GroupByPicker } from "@/modules/views/ui/components/group-by";
import {
  type LayoutOptions,
  useLayoutSettings,
} from "@/modules/views/ui/components/layout-settings";
import { readGroupBy } from "@/modules/views/ui/helpers/board";
import { readGroupRules, readRowsBy, rulesPatch } from "@/modules/views/ui/helpers/groups";
import { t } from "@/shared/ui/helpers/lang";

/** The layouts that show notes in groups. */
type GroupedLayout = Extract<Layout, "board" | "sections">;

/** Choosing a layout's groups, among its options: a board's columns and rows, or the Sections. */
export function GroupsPicker({
  layout,
  options,
}: {
  layout: GroupedLayout;
  options: LayoutOptions;
}) {
  const rules = readGroupRules(options.get("groups"));
  return (
    <GroupByPicker
      label={layout === "board" ? t.groups.columns : t.groups.sections}
      value={readGroupBy(options.get("groupBy"))}
      onChange={(next) => options.set("groupBy", next)}
      rules={rules}
      onRulesChange={(next) => options.set("groups", rulesPatch(rules, next))}
      {...(layout === "board" && {
        rowsBy: readRowsBy(options.get("rowsBy")),
        onRowsByChange: (next) => options.set("rowsBy", next),
      })}
    />
  );
}

/** Above the groups: their picker, where the page's toolbar doesn't hold it, and the last move. */
export function GroupsBar({ layout, said }: { layout: GroupedLayout; said: string }) {
  const { editable, columnsInToolbar, options } = useLayoutSettings();
  return (
    <>
      {editable && !columnsInToolbar && (
        <div className="mb-2 flex items-center gap-2">
          <GroupsPicker layout={layout} options={options} />
        </div>
      )}
      <output className="sr-only">{said}</output>
    </>
  );
}
