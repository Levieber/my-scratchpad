import { CheckCircle2Icon } from "lucide-react";

import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { cn } from "@/shared/ui/helpers/utils";

import { BRL, BUDGETS, entryInBrl, type LedgerEntry } from "./finances-data";

export function KpiCard({
  label,
  value,
  sub,
  tone = "default",
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "default" | "success" | "destructive";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card px-4 py-3">
      <span className="truncate text-label font-semibold tracking-wider text-muted-foreground uppercase">
        {label}
      </span>
      <span
        className={cn(
          "truncate text-xl font-bold tabular-nums",
          tone === "success" && "text-success",
          tone === "destructive" && "text-destructive",
        )}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  );
}

export function BudgetsCard({ byCategory }: { byCategory: Record<string, number> }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5">
      {Object.entries(BUDGETS).map(([cat, limit]) => {
        const used = byCategory[cat] ?? 0;
        const pct = Math.min(100, Math.round((used / limit) * 100));
        const left = limit - used;
        return (
          <div key={cat} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium capitalize">{cat}</span>
              <span className="text-muted-foreground tabular-nums">
                {BRL.format(used)} / {BRL.format(limit)} ·{" "}
                <strong className={left < 0 ? "text-destructive" : "text-foreground"}>
                  {BRL.format(left)} left
                </strong>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  pct >= 90 ? "bg-destructive" : pct >= 70 ? "bg-warning" : "bg-success",
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function LedgerTable({
  entries,
  usdRate,
  onAdvanceStatus,
}: {
  entries: readonly LedgerEntry[];
  usdRate: number;
  onAdvanceStatus: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-136 border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/50 text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Date</th>
            <th className="px-3 py-2 font-medium">What</th>
            <th className="px-3 py-2 font-medium">Category</th>
            <th className="px-3 py-2 font-medium">Account</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 text-right font-medium">In BRL</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {entries.map((entry) => {
            const brl = entryInBrl(entry, usdRate);
            return (
              <tr key={entry.id} className="hover:bg-muted/30">
                <td className="px-3 py-2 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {entry.date}
                </td>
                <td className="max-w-xs px-3 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="wrap-anywhere">{entry.what}</span>
                    {entry.author !== "You" && (
                      <MetaBadge variant="secondary">{entry.author}</MetaBadge>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <MetaBadge variant="muted">{entry.category}</MetaBadge>
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">
                  {entry.account}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="px-2"
                    onClick={() => onAdvanceStatus(entry.id)}
                  >
                    <CheckCircle2Icon
                      className={cn(
                        entry.status === "reconciled"
                          ? "text-success"
                          : entry.status === "cleared"
                            ? "text-primary"
                            : "text-muted-foreground",
                      )}
                    />
                    {entry.status}
                  </Button>
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right font-mono whitespace-nowrap tabular-nums",
                    brl >= 0 ? "text-success" : "text-foreground",
                  )}
                >
                  {BRL.format(brl)}
                  {entry.currency === "USD" && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      (US$ {Math.abs(entry.amount).toFixed(0)})
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
