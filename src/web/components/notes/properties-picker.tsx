import { readHighlightRules, readPropertyNames } from "@/shared/layouts";
import { HighlightsPicker } from "@/web/components/notes/highlights-picker";
import type { LayoutOptions } from "@/web/components/notes/layout-settings";
import { FilterMultiSelect } from "@/web/components/shell/multi-select";
import { useProperties } from "@/web/hooks/notes.hook";
import { t } from "@/web/lib/lang";

/**
 * Choosing what a view shows of its notes' properties: which, in the order picked (a column each
 * in a table), and its highlight rules. The choices are the properties in use; what the view
 * already names stays choosable though no note has it now.
 */
export function PropertiesPicker({ options }: { options: LayoutOptions }) {
  const inUse = useProperties();
  const shown = readPropertyNames(options.get("properties"));
  const rules = readHighlightRules(options.get("highlight"));
  const names = [...new Set([...inUse.map((p) => p.name), ...shown])];
  const meta = new Map(inUse.map((p) => [p.name, p.notes]));
  if (!names.length && !rules.length) return null;
  return (
    <>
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
