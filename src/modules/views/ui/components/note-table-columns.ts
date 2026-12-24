import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_basic,
  type SortingState,
  tableFeatures,
} from "@tanstack/react-table";

import type { Note } from "@/app/ui/helpers/api";
import { computedOf } from "@/modules/blocks/ui/helpers/computing";
import { type PropertySort, rawValue } from "@/modules/properties/domain/properties";
import { TABLE_COLUMNS, type TableColumn } from "@/modules/views/domain/layouts";
import { columnOf, tableValue } from "@/modules/views/domain/sorting";
import { TABLE_LABELS } from "@/modules/views/ui/helpers/table-labels";
import { isNumeric } from "@/modules/views/ui/helpers/view-properties";

export const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic },
});
const helper = createColumnHelper<typeof features, Note>();

const allColumns = helper.columns(
  TABLE_COLUMNS.map((c) =>
    helper.accessor((n) => tableValue(n, c), {
      id: c,
      header: TABLE_LABELS[c],
      sortFn: "basic",
      // The most done and the latest are what one sorts these by to see first.
      sortDescFirst: c === "progress" || c === "updated",
    }),
  ),
);

/**
 * The header the table shows a sort on: its column, or the column of its property (the one whose
 * magnitude it is too). The order itself comes from the server (views/domain/sorting.ts), so the table
 * only says which header is pressed.
 */
export const toSorting = (sort: PropertySort | null): SortingState =>
  sort ? [{ id: columnOf(sort) ?? propertyColumnId(sort.by), desc: sort.desc }] : [];

/**
 * The sort a header press asks for: that column, or that property, which keeps being a magnitude
 * while the same property's header is pressed again.
 */
export function sortOfHeader(
  id: string,
  desc: boolean,
  current: PropertySort | null,
): PropertySort {
  const property = propertyOfColumn(id);
  if (property === null) return { by: id, desc };
  return {
    by: property,
    desc,
    ...(current?.abs && current.by === property && { abs: true as const }),
  };
}

/**
 * The table's columns: those its settings name, with a column per shown property after the title.
 * A header sorts by its column or property (the server orders every match, views/domain/sorting.ts),
 * but for those in `unsortable`.
 */
export function columnsFor(
  shown: readonly TableColumn[],
  properties: readonly string[],
  unsortable: ReadonlySet<string> = new Set(),
) {
  const fixed = allColumns.filter((c) => shown.includes(c.id as TableColumn));
  const own = properties.map((name) =>
    helper.accessor((n) => rawValue(n.tags, name) ?? "", {
      id: propertyColumnId(name),
      header: name,
      enableSorting: !unsortable.has(name),
    }),
  ) as unknown as typeof allColumns;
  const at = fixed.findIndex((c) => c.id === "title") + 1;
  return [...fixed.slice(0, at), ...own, ...fixed.slice(at)];
}

/** The properties whose every value is a number or money: their column lines up on the right. */
export const numericProperties = (properties: readonly string[], notes: readonly Note[]) =>
  new Set(
    properties.filter((name) => {
      // A formula's column has its figures beside the note, not in a tag.
      const worked = notes.flatMap((n) => computedOf(n, name) ?? []);
      if (worked.length) {
        const figures = worked.filter((v) => v.type !== "none");
        return figures.length > 0 && figures.every((v) => v.type !== "date" && v.type !== "text");
      }
      const values = notes.flatMap((n) => rawValue(n.tags, name) ?? []);
      return values.length > 0 && values.every(isNumeric);
    }),
  );

/** The id of the column a property is in a table: never one of the fixed columns' names. */
export const propertyColumnId = (name: string) => `property:${name}`;

export const propertyOfColumn = (id: string) =>
  id.startsWith("property:") ? id.slice("property:".length) : null;
