import type { Row } from "@tanstack/react-table";

import type { Note } from "@/app/ui/helpers/api";
import { NoteContextMenu, NoteMenu } from "@/modules/notes/ui/components/note-menu";
import { PropertyCell } from "@/modules/properties/ui/components/property-values";
import type { TableColumn } from "@/modules/views/domain/layouts";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { Cell } from "@/modules/views/ui/components/note-table-cell";
import { type features, propertyOfColumn } from "@/modules/views/ui/components/note-table-columns";
import { cn } from "@/shared/ui/helpers/utils";

// Stacked, a row is a grid: the title and words down the left, figures down the right, each
// filling its own side from the top.
const STACKED_ROW =
  "max-wide:grid max-wide:grid-flow-row-dense max-wide:grid-cols-[minmax(0,1fr)_auto_auto] max-wide:gap-x-3 max-wide:border-b max-wide:border-border max-wide:px-3 max-wide:py-2.5 max-wide:last:border-b-0";
const STACKED_CELL = "max-wide:block max-wide:border-0 max-wide:p-0 max-wide:empty:hidden";

/** A note as a row of the table, its cells stacked on a phone when the view asks. */
export function TableRow({
  row,
  numeric,
  stacked,
  current,
}: {
  row: Row<typeof features, Note>;
  /** The properties whose column lines up on the right. */
  numeric: ReadonlySet<string>;
  stacked: boolean;
  current: boolean;
}) {
  const { editable } = useLayoutSettings();
  const cells = (
    <>
      {row.getAllCells().map((cell) => {
        const property = propertyOfColumn(cell.column.id);
        const figure = property !== null && numeric.has(property);
        return (
          <td
            key={cell.id}
            role={stacked ? "cell" : undefined}
            data-column={cell.column.id}
            className={cn(
              "border-b border-border px-3 py-2.5 align-top",
              cell.column.id === "title" ? "min-w-48" : "text-muted-foreground",
              // A date or an amount reads as one piece.
              (cell.column.id === "updated" || property !== null) && "whitespace-nowrap",
              figure && "text-right tabular-nums",
              stacked && [
                STACKED_CELL,
                cell.column.id === "title" && "max-wide:min-w-0",
                // A long word in a pill is cut at its side's edge, not run under the figures.
                figure ? "max-wide:col-start-2" : "max-wide:col-start-1 max-wide:*:max-w-full",
              ],
            )}
          >
            {/* Without its header, a value says which column it is to a screen reader. */}
            {stacked && cell.column.id !== "title" && (
              <span className="sr-only wide:hidden">
                {property ?? String(cell.column.columnDef.header)}{" "}
              </span>
            )}
            {property === null ? (
              <Cell note={row.original} column={cell.column.id as TableColumn} inPinned={false} />
            ) : (
              <PropertyCell note={row.original} name={property} />
            )}
          </td>
        );
      })}
      {editable && (
        <td
          role={stacked ? "cell" : undefined}
          className={cn(
            "w-0 border-b border-border py-1.5 pr-1.5 align-top",
            stacked && [
              STACKED_CELL,
              "max-wide:col-start-3 max-wide:row-span-2 max-wide:row-start-1 max-wide:w-auto",
            ],
          )}
        >
          <NoteMenu note={row.original} className="relative z-10" />
        </td>
      )}
    </>
  );
  const className = cn(
    "group/row relative last:*:border-b-0 hover:bg-muted/50 aria-current:bg-muted/50",
    stacked && STACKED_ROW,
  );
  return editable ? (
    <NoteContextMenu
      note={row.original}
      render={
        <tr role={stacked ? "row" : undefined} aria-current={current} className={className} />
      }
    >
      {cells}
    </NoteContextMenu>
  ) : (
    <tr role={stacked ? "row" : undefined} aria-current={current} className={className}>
      {cells}
    </tr>
  );
}
