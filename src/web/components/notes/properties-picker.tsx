import type { LayoutOptions } from "@/web/components/notes/layout-settings";
import { FilterMultiSelect } from "@/web/components/shell/multi-select";
import { FilterSelect } from "@/web/components/shell/select";
import { useProperties } from "@/web/hooks/notes.hook";
import { t } from "@/web/lib/lang";
import { readDeadline, readProperties } from "@/web/lib/view-properties";

/**
 * Choosing what a view shows of its notes' properties: which, in the order picked (a column each
 * in a table), and which date property it highlights when close or overdue. The choices are the
 * properties in use; what the view already names stays choosable though no note has it now.
 */
export function PropertiesPicker({ options }: { options: LayoutOptions }) {
  const inUse = useProperties();
  const shown = readProperties(options.get("properties"));
  const deadline = readDeadline(options.get("deadline"));
  const names = [...new Set([...inUse.map((p) => p.name), ...shown])];
  const dates = [
    ...new Set([
      ...inUse.filter((p) => p.types.includes("date")).map((p) => p.name),
      ...(deadline ? [deadline] : []),
    ]),
  ];
  const meta = new Map(inUse.map((p) => [p.name, p.notes]));
  if (!names.length) return null;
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
      {dates.length > 0 && (
        <FilterSelect
          label={t.properties.deadline}
          popupLabel={t.properties.pickDeadline}
          allOption={{ label: t.properties.noDeadline, triggerLabel: t.properties.noDeadline }}
          options={dates.map((name) => ({ value: name, label: name }))}
          value={deadline ?? ""}
          onValueChange={(next) => options.set("deadline", next || null)}
        />
      )}
    </>
  );
}
