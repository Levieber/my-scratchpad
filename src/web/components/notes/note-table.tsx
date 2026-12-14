import {
  createColumnHelper,
  createSortedRowModel,
  functionalUpdate,
  rowSortingFeature,
  sortFn_basic,
  type SortingState,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useMemo } from "react";

import type { KnownViewOptions } from "@/shared/domain";
import { isObject, TABLE_COLUMNS, type TableColumn } from "@/shared/layouts";
import { useLayoutOption, useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { NoteContextMenu, NoteMenu } from "@/web/components/notes/note-menu";
import { Cell } from "@/web/components/notes/note-table-cell";
import { Button } from "@/web/components/shell/button";
import { SectionLabel } from "@/web/components/shell/section-label";
import type { Listed } from "@/web/hooks/listed.hook";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { tableValue } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic },
});
const helper = createColumnHelper<typeof features, Note>();

const LABELS: Record<TableColumn, string> = {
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

type TableSort = NonNullable<KnownViewOptions["sort"]>;

/**
 * A view's `options.sort`, if it is one this app can read (a newer app may have written it) by a
 * column shown here.
 */
const sortReader =
  (shown: readonly TableColumn[]) =>
  (value: unknown): TableSort | null =>
    isObject(value) && shown.some((c) => c === value["by"])
      ? { by: value["by"] as TableColumn, desc: value["desc"] === true }
      : null;

const toSorting = (sort: TableSort | null): SortingState =>
  sort ? [{ id: sort.by, desc: sort.desc ?? false }] : [];

/**
 * The notes as a table, sorted by a column header (kept in the view's `options.sort`). Sorts
 * what is loaded; the server's order (latest first, pinned on top) until a column is chosen. Shows
 * the columns its settings name, and a menu on each row among your own notes.
 */
export function NoteTable({ listed }: { listed: Listed }) {
  const { top, rest, currentId } = listed;
  const { editable, columns: shown } = useLayoutSettings();
  const data = useMemo(() => [...top, ...rest], [top, rest]);
  const columns = useMemo(
    () => allColumns.filter((c) => shown.includes(c.id as TableColumn)),
    [shown],
  );
  const [sort, setSort] = useLayoutOption(
    "sort",
    useMemo(() => sortReader(shown), [shown]),
  );
  const sorting = toSorting(sort);
  const table = useTable({
    features,
    columns,
    data,
    getRowId: (n) => n.id,
    enableMultiSort: false,
    state: { sorting },
    onSortingChange: (updater) => {
      const [first] = functionalUpdate(updater, sorting);
      setSort(first ? { by: first.id as TableColumn, desc: first.desc } : null);
    },
  });

  return (
    <>
      {/* One sheet, as a note is: a card's surface inside a soft edge. `overflow-clip` rounds
          its corners without making it a scroll container, so the header still sticks. The sheet
          grows with a table wider than the column (`w-fit`), so the page's body scrolls sideways
          to its last columns rather than the clip hiding them. */}
      <div
        data-slot="pad-table"
        className="w-fit min-w-full overflow-clip rounded-lg border border-border bg-card"
      >
        <table className="w-full border-separate border-spacing-0 text-left text-caption">
          {/* Flush with the page body's scroll edge, above its top padding (0 where it isn't in
              one, a table in a note); above what rows lift over their cover (z-10: a parent's
              link, the row's menu). */}
          <thead className="sticky -top-(--page-top,0px) z-20">
            <tr className="bg-muted">
              {table.getFlatHeaders().map((header) => {
                const dir = header.column.getIsSorted();
                const Arrow = dir === "desc" ? ArrowDownIcon : ArrowUpIcon;
                return (
                  <th
                    key={header.id}
                    aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : undefined}
                    className="border-b border-border px-1 py-1"
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      // With the header's own padding, the cells', so a label starts where its
                      // column does.
                      className="px-2 text-muted-foreground"
                      onClick={header.column.getToggleSortingHandler()}
                    >
                      <SectionLabel render={<span />}>
                        {LABELS[header.column.id as TableColumn]}
                      </SectionLabel>
                      <Arrow className={cn("size-3.5", !dir && "invisible")} aria-hidden="true" />
                    </Button>
                  </th>
                );
              })}
              {editable && (
                <th className="border-b border-border">
                  <span className="sr-only">{t.notes.options}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => {
              const cells = (
                <>
                  {row.getAllCells().map((cell) => (
                    <td
                      key={cell.id}
                      data-column={cell.column.id}
                      className={cn(
                        "border-b border-border px-3 py-2.5 align-top",
                        cell.column.id === "title" ? "min-w-48" : "text-muted-foreground",
                        cell.column.id === "updated" && "whitespace-nowrap",
                      )}
                    >
                      <Cell
                        note={row.original}
                        column={cell.column.id as TableColumn}
                        inPinned={false}
                      />
                    </td>
                  ))}
                  {editable && (
                    <td className="w-0 border-b border-border py-1.5 pr-1.5 align-top">
                      <NoteMenu note={row.original} className="relative z-10" />
                    </td>
                  )}
                </>
              );
              const rowClassName =
                "group/row relative last:*:border-b-0 hover:bg-muted/50 aria-current:bg-muted/50";
              return editable ? (
                <NoteContextMenu
                  key={row.id}
                  note={row.original}
                  render={<tr aria-current={currentId === row.id} className={rowClassName} />}
                >
                  {cells}
                </NoteContextMenu>
              ) : (
                <tr key={row.id} aria-current={currentId === row.id} className={rowClassName}>
                  {cells}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ListEnd listed={listed} />
    </>
  );
}
