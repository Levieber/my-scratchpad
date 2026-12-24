import { functionalUpdate, useTable } from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useMemo } from "react";

import type { Listed } from "@/app/ui/hooks/listed.hook";
import { computingOf } from "@/modules/blocks/ui/helpers/computing";
import { runningNames } from "@/modules/formulas/domain/formula";
import { ListEnd } from "@/modules/notes/ui/components/list-end";
import { usePropertyContext } from "@/modules/properties/ui/components/property-context";
import {
  readTableColumns,
  readTableNarrow,
  type TableColumn,
} from "@/modules/views/domain/layouts";
import { optionOf, sortOfOption } from "@/modules/views/domain/sorting";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import {
  columnsFor,
  features,
  numericProperties,
  propertyOfColumn,
  sortOfHeader,
  toSorting,
} from "@/modules/views/ui/components/note-table-columns";
import { TableRow } from "@/modules/views/ui/components/note-table-row";
import { TableTotals } from "@/modules/views/ui/components/table-totals";
import { TABLE_LABELS } from "@/modules/views/ui/helpers/table-labels";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { Button } from "@/shared/ui/components/controls/button";
import { Skeleton } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * The notes as a table, sorted by a column or property header (kept in the view's `options.sort`,
 * as the Sort control sets it); the notes come in that order, or the latest first and pinned on
 * top until a header is chosen. Shows
 * the columns its settings name, and a menu on each row among your own notes.
 */
export function NoteTable({ listed }: { listed: Listed }) {
  const { top, rest } = listed;
  const { editable, columns: allowed, options } = useLayoutSettings();
  // A view narrows what its place shows, never widens it. Read once per stored value, so the
  // table's columns keep their identity between renders.
  const stored = options.get("tableColumns");
  const shown = useMemo(() => {
    const chosen = readTableColumns(stored);
    return chosen ? chosen.filter((c) => allowed.includes(c)) : allowed;
  }, [stored, allowed]);
  const data = useMemo(() => [...top, ...rest], [top, rest]);
  const { properties } = usePropertyContext();
  // A running sum adds up in the sort's order: its own column can't be the sort, and the view
  // can't be left without one. As text, so the columns keep their identity between renders.
  const formulas = JSON.stringify(computingOf(options).formula);
  const running = useMemo(() => runningNames(JSON.parse(formulas) as string[]), [formulas]);
  const columns = useMemo(
    () => columnsFor(shown, properties, running),
    [shown, properties, running],
  );
  const numeric = useMemo(() => numericProperties(properties, data), [properties, data]);
  const stacked = readTableNarrow(options.get("tableNarrow")) === "stacked";
  const sort = sortOfOption(options.get("sort"));
  const sorting = toSorting(sort);
  const table = useTable({
    features,
    columns,
    data,
    getRowId: (n) => n.id,
    enableMultiSort: false,
    // The notes arrive in order (NoteLayout), so a header only says which sort to ask for.
    manualSorting: true,
    enableSortingRemoval: running.size === 0,
    state: { sorting },
    onSortingChange: (updater) => {
      const [first] = functionalUpdate(updater, sorting);
      options.set("sort", first ? optionOf(sortOfHeader(first.id, first.desc, sort)) : null);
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
        className={cn(
          "w-fit min-w-full overflow-clip rounded-lg border border-border bg-card",
          stacked && "max-wide:w-full",
        )}
      >
        {/* Stacked, `display` changes, which drops the table's semantics in some browsers: the
            roles say them again. */}
        <table
          role={stacked ? "table" : undefined}
          className={cn(
            "w-full border-separate border-spacing-0 text-left text-caption",
            stacked && "max-wide:block",
          )}
        >
          {/* Flush with the page body's scroll edge, above its top padding (0 where it isn't in
              one, a table in a note); above what rows lift over their cover (z-10: a parent's
              link, the row's menu). */}
          {/* Stacked, there are no columns to head: the Sort control orders them. */}
          <thead className={cn("sticky -top-(--page-top,0px) z-20", stacked && "max-wide:hidden")}>
            <tr className="bg-muted">
              {table.getFlatHeaders().map((header) => {
                const dir = header.column.getIsSorted();
                const Arrow = dir === "desc" ? ArrowDownIcon : ArrowUpIcon;
                const property = propertyOfColumn(header.column.id);
                const label = (
                  <SectionLabel render={<span />}>
                    {property ?? TABLE_LABELS[header.column.id as TableColumn]}
                  </SectionLabel>
                );
                return (
                  <th
                    key={header.id}
                    aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "border-b border-border px-1 py-1",
                      property !== null && numeric.has(property) && "text-right",
                    )}
                  >
                    {header.column.getCanSort() ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        // With the header's own padding, the cells', so a label starts where its
                        // column does.
                        className="px-2 text-muted-foreground"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {label}
                        <Arrow className={cn("size-3.5", !dir && "invisible")} aria-hidden="true" />
                      </Button>
                    ) : (
                      <span className="inline-block px-2">{label}</span>
                    )}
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
          <tbody
            role={stacked ? "rowgroup" : undefined}
            className={stacked ? "max-wide:block" : undefined}
          >
            {table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                row={row}
                numeric={numeric}
                stacked={stacked}
                current={listed.currentId === row.id}
              />
            ))}
          </tbody>
          <TableTotals
            columns={table.getFlatHeaders().length + (editable ? 1 : 0)}
            stacked={stacked}
          />
        </table>
        {!listed.answered && listed.top.length + listed.rest.length === 0 && (
          <Skeleton shape="table" />
        )}
      </div>
      <ListEnd listed={listed} quiet />
    </>
  );
}
