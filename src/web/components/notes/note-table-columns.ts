import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_basic,
  type SortingState,
  tableFeatures,
} from "@tanstack/react-table";

import type { KnownViewOptions } from "@/shared/domain";
import { isObject, TABLE_COLUMNS, type TableColumn } from "@/shared/layouts";
import { valueOf } from "@/shared/properties";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { tableValue } from "@/web/lib/listing";
import { formatValue } from "@/web/lib/view-properties";

export const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic },
});
const helper = createColumnHelper<typeof features, Note>();

export const LABELS: Record<TableColumn, string> = {
  title: t.common.title,
  tags: t.common.tags,
  author: t.notes.author,
  progress: t.notes.progress,
  updated: t.notes.updated,
};

const allColumns = helper.columns(
  TABLE_COLUMNS.map((c) =>
    helper.accessor((n) => tableValue(n, c), {
      id: c,
      header: LABELS[c],
      sortFn: "basic",
      // The most done and the latest are what one sorts these by to see first.
      sortDescFirst: c === "progress" || c === "updated",
    }),
  ),
);

export type TableSort = NonNullable<KnownViewOptions["sort"]>;

/**
 * A view's `options.sort`, if it is one this app can read (a newer app may have written it) by a
 * column shown here.
 */
export const sortReader =
  (shown: readonly TableColumn[]) =>
  (value: unknown): TableSort | null =>
    isObject(value) && shown.some((c) => c === value["by"])
      ? { by: value["by"] as TableColumn, desc: value["desc"] === true }
      : null;

export const toSorting = (sort: TableSort | null): SortingState =>
  sort ? [{ id: sort.by, desc: sort.desc ?? false }] : [];

const valueIn = (n: Note, name: string) => n.tags.map((tag) => valueOf(tag, name)).find(Boolean);

/**
 * The table's columns: those its settings name, with a column per shown property after the title.
 * A property's column isn't sortable from here: the server sorts by a property.
 */
export function columnsFor(shown: readonly TableColumn[], properties: readonly string[]) {
  const fixed = allColumns.filter((c) => shown.includes(c.id as TableColumn));
  const own = properties.map((name) =>
    helper.accessor((n) => valueIn(n, name) ?? "", {
      id: propertyColumnId(name),
      header: name,
      enableSorting: false,
    }),
  ) as unknown as typeof allColumns;
  const at = fixed.findIndex((c) => c.id === "title") + 1;
  return [...fixed.slice(0, at), ...own, ...fixed.slice(at)];
}

/** The properties whose every value is a number or money: their column lines up on the right. */
export const numericProperties = (properties: readonly string[], notes: readonly Note[]) =>
  new Set(
    properties.filter((name) => {
      const values = notes.flatMap((n) => {
        const v = valueIn(n, name);
        return v ? [formatValue(v).numeric] : [];
      });
      return values.length > 0 && values.every(Boolean);
    }),
  );

/** The id of the column a property is in a table: never one of the fixed columns' names. */
export const propertyColumnId = (name: string) => `property:${name}`;

export const propertyOfColumn = (id: string) =>
  id.startsWith("property:") ? id.slice("property:".length) : null;
