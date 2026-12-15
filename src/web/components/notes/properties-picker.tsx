import {
  type Layout,
  readHighlightRules,
  readPropertyNames,
  readTableColumns,
  TABLE_COLUMNS,
} from "@/shared/layouts";
import { HighlightsPicker } from "@/web/components/notes/highlights-picker";
import type { LayoutOptions } from "@/web/components/notes/layout-settings";
import { FilterMultiSelect } from "@/web/components/shell/multi-select";
import { useProperties } from "@/web/hooks/notes.hook";
import { t } from "@/web/lib/lang";
import { TABLE_LABELS } from "@/web/lib/table-labels";

// The title is always shown, so it isn't one to choose.
const CHOOSABLE_COLUMNS = TABLE_COLUMNS.filter((c) => c !== "title").map((c) => ({
  value: c,
  label: TABLE_LABELS[c],
}));

/**
 * Choosing what a view shows of its notes' properties: which, in the order picked (a column each
 * in a table), and its highlight rules. The choices are the properties in use; what the view
 * already names stays choosable though no note has it now.
 */
export function PropertiesPicker({ options, layout }: { options: LayoutOptions; layout: Layout }) {
  const inUse = useProperties();
  const shown = readPropertyNames(options.get("properties"));
  const rules = readHighlightRules(options.get("highlight"));
  const names = [...new Set([...inUse.map((p) => p.name), ...shown])];
  const meta = new Map(inUse.map((p) => [p.name, p.notes]));
  const columns = readTableColumns(options.get("tableColumns")) ?? TABLE_COLUMNS;
  if (!names.length && !rules.length && layout !== "table") return null;
  return (
    <>
      {layout === "table" && (
        <FilterMultiSelect
          label={t.properties.tableColumns}
          popupLabel={t.properties.pickTableColumns}
          listLabel={t.properties.tableColumnsList}
          options={CHOOSABLE_COLUMNS}
          value={columns.filter((c) => c !== "title")}
          onValueChange={(next) => options.set("tableColumns", next)}
        />
      )}
      <FilterMultiSelect
        label={shown.length ? t.properties.showCount(shown.length) : t.properties.show}
        popupLabel={t.properties.pickShown}
        listLabel={t.properties.shownList}
        options={names.map((name) => ({ value: name, label: name, meta: meta.get(name) ?? 0 }))}
        value={shown}
        onValueChange={(next) => {
          // Kept in the order they were picked, which is the order they show in.
          const kept = shown.filter((n) => next.includes(n));
          options.set("properties", [...kept, ...next.filter((n) => !kept.includes(n))]);
        }}
        search={{ label: t.properties.find, empty: t.properties.noneNamed }}
      />
      <HighlightsPicker rules={rules} onChange={(next) => options.set("highlight", next)} />
    </>
  );
}
