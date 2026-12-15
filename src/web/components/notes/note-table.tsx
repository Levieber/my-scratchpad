import { functionalUpdate, useTable } from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useMemo } from "react";

import type { TableColumn } from "@/shared/layouts";
import { useLayoutOption, useLayoutSettings } from "@/web/components/notes/layout-settings";
import { ListEnd } from "@/web/components/notes/list-end";
import { NoteContextMenu, NoteMenu } from "@/web/components/notes/note-menu";
import { Cell } from "@/web/components/notes/note-table-cell";
import {
  columnsFor,
  features,
  LABELS,
  numericProperties,
  propertyOfColumn,
  sortReader,
  toSorting,
} from "@/web/components/notes/note-table-columns";
import { PropertyCell } from "@/web/components/notes/note-table-property";
import { Button } from "@/web/components/shell/button";
import { SectionLabel } from "@/web/components/shell/section-label";
import type { Listed } from "@/web/hooks/listed.hook";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";
import { readDeadline, readProperties, withDeadline } from "@/web/lib/view-properties";

/**
 * The notes as a table, sorted by a column header (kept in the view's `options.sort`). Sorts
 * what is loaded; the server's order (latest first, pinned on top) until a column is chosen. Shows
 * the columns its settings name, and a menu on each row among your own notes.
 */
export function NoteTable({ listed }: { listed: Listed }) {
  const { top, rest, currentId } = listed;
  const { editable, columns: shown } = useLayoutSettings();
  const data = useMemo(() => [...top, ...rest], [top, rest]);
  const [chosen] = useLayoutOption("properties", readProperties);
  const [deadline] = useLayoutOption("deadline", readDeadline);
  const properties = useMemo(() => withDeadline(chosen, deadline), [chosen, deadline]);
  const columns = useMemo(() => columnsFor(shown, properties), [shown, properties]);
  const numeric = useMemo(() => numericProperties(properties, data), [properties, data]);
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
                const property = propertyOfColumn(header.column.id);
                if (property !== null)
                  return (
                    <th
                      key={header.id}
                      className={cn(
                        "border-b border-border px-3 py-1",
                        numeric.has(property) && "text-right",
                      )}
                    >
                      <SectionLabel render={<span />}>{property}</SectionLabel>
                    </th>
                  );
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
                        // A date or an amount reads as one piece.
                        (cell.column.id === "updated" ||
                          propertyOfColumn(cell.column.id) !== null) &&
                          "whitespace-nowrap",
                        numeric.has(propertyOfColumn(cell.column.id) ?? "") &&
                          "text-right tabular-nums",
                      )}
                    >
                      {propertyOfColumn(cell.column.id) !== null ? (
                        <PropertyCell
                          note={row.original}
                          name={propertyOfColumn(cell.column.id)!}
                        />
                      ) : (
                        <Cell
                          note={row.original}
                          column={cell.column.id as TableColumn}
                          inPinned={false}
                        />
                      )}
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
