import { LockIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { PadHistoryData } from "@/shared/components";
import { isRise } from "@/shared/property-history";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import { usePropertyHistory } from "@/web/hooks/property-history.hook";
import type { SharedNote } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";
import { formatValue, propertyLabel } from "@/web/lib/view-properties";

type Row = { value: string | null; delta: string | null; date: string; author?: string };

const CARD =
  "@container flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-background px-4 py-3 text-left text-base/normal";

// A narrow card (a phone, a column of a row) sets each change in two lines: date and value, then
// change and author.
const LINE = "@max-md:grid @max-md:grid-cols-2 @max-md:gap-x-3";
const CELL =
  "border-t border-border py-1.5 pr-3 align-top last:pr-0 @max-md:border-t-0 @max-md:p-0";

const value = (raw: string) => formatValue(raw).text;
const delta = (raw: string) => (isRise(raw) ? "+" : "") + value(raw);

function Changes({ rows, authored }: { rows: readonly Row[]; authored: boolean }) {
  const columns = [
    t.components.historyDate,
    t.components.historyValue,
    t.components.historyChange,
    ...(authored ? [t.components.historyAuthor] : []),
  ];
  return (
    <table className="w-full border-collapse text-caption tabular-nums @max-md:block">
      <thead className="@max-md:sr-only">
        <tr>
          {columns.map((column) => (
            <th
              key={column}
              className="py-1 pr-3 text-left text-label font-semibold tracking-wider text-muted-foreground uppercase"
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="@max-md:block">
        {rows.map((row, i) => (
          <tr
            // oxlint-disable-next-line react/no-array-index-key -- a shared row has no id
            key={i}
            className={cn(LINE, "@max-md:border-t @max-md:border-border @max-md:py-1.5")}
          >
            <td className={cn(CELL, "text-muted-foreground")}>{value(row.date)}</td>
            <td
              className={cn(CELL, "font-semibold wrap-anywhere text-foreground @max-md:text-right")}
            >
              {row.value === null ? (
                <span className="font-normal text-muted-foreground">
                  {t.components.historyCleared}
                </span>
              ) : (
                value(row.value)
              )}
            </td>
            <td className={cn(CELL, "wrap-anywhere text-muted-foreground")}>
              {row.delta === null ? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">{t.components.historyNoChange}</span>
                </>
              ) : (
                delta(row.delta)
              )}
            </td>
            {authored && (
              <td className={cn(CELL, "@max-md:text-right")}>
                {row.author !== undefined && (
                  <MetaBadge
                    variant={row.author === "human" ? "muted" : "secondary"}
                    // A long name is cut short, never pushing the card wider; the title says it whole.
                    className="max-w-48 @max-md:max-w-full"
                    title={row.author}
                  >
                    <span className="truncate">{row.author}</span>
                  </MetaBadge>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Card({
  heading,
  count,
  nested,
  children,
}: {
  heading: string;
  count?: number | undefined;
  nested: boolean;
  children: ReactNode;
}) {
  return (
    <section
      data-slot="pad-history"
      aria-label={t.components.historyRegion(heading)}
      className={cn(CARD, !nested && "my-3")}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="min-w-0 text-label font-semibold tracking-wider wrap-anywhere text-muted-foreground uppercase">
          {heading}
        </span>
        {count !== undefined && count > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {t.components.historyCount(count)}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

const Said = ({ children }: { children: ReactNode }) => (
  <span className="flex items-center gap-1.5 text-caption text-muted-foreground">{children}</span>
);

/** A live `pad-history`: how a property of the note it names (from `host`) changed. */
export function HistoryCard({
  history,
  host,
  nested = false,
}: {
  history: PadHistoryData;
  host: string;
  nested?: boolean;
}) {
  const { found, failed } = usePropertyHistory(history, host);
  const heading = history.label ?? propertyLabel(history.property);
  const unnamed = found?.unnamed;
  const problem = unnamed
    ? unnamed === "ambiguous"
      ? t.components.historyAmbiguous(history.from)
      : t.components.historyNoNote(history.from)
    : failed && t.components.historyFailed(failed);
  // A list its limit may have cut short doesn't say how many changes there are.
  const count = found?.rows && found.rows.length < history.limit ? found.rows.length : undefined;
  return (
    <Card heading={heading} count={count} nested={nested}>
      {problem ? (
        <span role="alert" className="text-caption wrap-anywhere text-destructive">
          {problem}
        </span>
      ) : found?.rows === undefined ? (
        <Said>…</Said>
      ) : found.rows.length === 0 ? (
        <Said>{t.components.historyEmpty}</Said>
      ) : (
        <Changes rows={found.rows} authored />
      )}
    </Card>
  );
}

/** A `pad-history` on a shared page: a shared note's values, as the server sends them by `ref`. */
export function SharedHistoryCard({
  found,
  nested = false,
}: {
  found: NonNullable<SharedNote["histories"]>[number];
  nested?: boolean;
}) {
  return (
    // A visitor isn't told the block's limit, so not how many changes there are either.
    <Card heading={found.label ?? ""} nested={nested}>
      {found.rows === null ? (
        <Said>
          <LockIcon className="size-3.5 shrink-0" aria-hidden />
          {t.components.historyNotShared}
        </Said>
      ) : found.rows.length === 0 ? (
        <Said>{t.components.historyEmpty}</Said>
      ) : (
        <Changes rows={found.rows} authored={false} />
      )}
    </Card>
  );
}
