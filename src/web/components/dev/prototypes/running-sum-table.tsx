import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";

import { Button } from "@/web/components/shell/button";
import { SectionLabel } from "@/web/components/shell/section-label";
import { cn } from "@/web/lib/utils";

import { type ledger, money } from "./running-sum-data";

type Rows = ReturnType<typeof ledger>;

/** The table layout as it is today, with a formula column holding the running balance. */
export function LedgerTable({
  rows,
  newest,
  stacked,
  onSort,
}: {
  rows: Rows;
  newest: boolean;
  /** On a phone, put the date under the title and the balance under the amount. */
  stacked: boolean;
  onSort: () => void;
}) {
  const Arrow = newest ? ArrowDownIcon : ArrowUpIcon;
  const wide = stacked ? "max-sm:hidden" : "";
  const narrow = stacked ? "block sm:hidden" : "hidden";
  const headers = [
    { label: "title", className: "" },
    { label: "date", className: wide, sorts: true },
    { label: "amount", className: "text-right" },
    { label: "balance", className: cn("text-right", wide) },
  ];
  const cell = "border-b border-border px-3 py-2.5 align-top group-last/row:border-b-0";
  return (
    <div className="w-fit min-w-full overflow-clip rounded-lg border border-border bg-card">
      <table className="w-full border-separate border-spacing-0 text-left text-caption">
        <thead className="sticky -top-(--page-top,0px) z-20">
          <tr className="bg-muted">
            {headers.map(({ label, className, sorts }) => (
              <th key={label} className={cn("border-b border-border px-1 py-1", className)}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2 text-muted-foreground"
                  {...(sorts && { onClick: onSort })}
                >
                  <SectionLabel render={<span />}>{label}</SectionLabel>
                  <Arrow className={cn("size-3.5", !sorts && "invisible")} aria-hidden="true" />
                </Button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.date}${row.title}`} className="group/row hover:bg-muted/50">
              <td className={cn(cell, stacked ? "sm:min-w-48" : "min-w-48")}>
                {row.title}
                <span className={cn(narrow, "text-xs text-muted-foreground")}>{row.date}</span>
              </td>
              <td className={cn(cell, "whitespace-nowrap text-muted-foreground", wide)}>
                {row.date}
              </td>
              <td className={cn(cell, "text-right whitespace-nowrap tabular-nums")}>
                {money(row.currency, row.amount)}
                <span className={cn(narrow, "text-xs text-muted-foreground")}>
                  <span className="sr-only">Balance </span>
                  {money(row.currency, row.balance)}
                </span>
              </td>
              <td className={cn(cell, "text-right font-semibold whitespace-nowrap", wide)}>
                <span className="tabular-nums">{money(row.currency, row.balance)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
