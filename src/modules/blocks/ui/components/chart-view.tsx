import { TableIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { type ChartData, type ChartKind, figuresOnly } from "@/modules/blocks/domain/chart";
import { Said } from "@/modules/blocks/ui/components/card-said";
import { CARD_SURFACE } from "@/modules/blocks/ui/components/card-surface";
import { ChartPlot } from "@/modules/blocks/ui/components/chart-plot";
import { formatResult } from "@/modules/formulas/domain/formula";
import { parseGroupLabel } from "@/modules/views/ui/helpers/total-groups";
import { formatValue } from "@/modules/views/ui/helpers/view-properties";
import { Toggle } from "@/shared/ui/components/controls/toggle";
import { Loading } from "@/shared/ui/components/messages/loading";
import { locale, t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/** What the columns are: a history's dates, or the keys of a total's groups. */
export type ChartAxis = "dates" | "groups";

/** How a column is named: whole in the table, and `brief` on an axis, which has little room. */
const columnLabel = (
  axis: ChartAxis,
  key: string | null,
  months: boolean,
  brief?: { sameYear: boolean },
) => {
  if (axis === "dates") {
    const date = formatValue(key ?? "");
    return brief?.sameYear ? date.brief : date.text;
  }
  // The notes a grouping leaves out have no date only when it groups by month.
  if (key === null) return months ? t.groups.noDate : t.groups.noGroup;
  const month = brief ? "short" : "long";
  return parseGroupLabel(key, locale, t.groups.noDate, month, !brief?.sameYear);
};

/** Whether every dated column is of one year, which an axis then leaves out. */
const inOneYear = (keys: ChartData["keys"]) =>
  new Set(keys.flatMap((key) => (key === null ? [] : [key.slice(0, 4)]))).size === 1;

function ChartTable({
  heading,
  axis,
  data,
}: {
  heading: string;
  axis: ChartAxis;
  data: ChartData;
}) {
  const months = data.by === "month";
  const header = "py-1 pr-3 text-left text-label font-semibold text-muted-foreground uppercase";
  return (
    <table className="w-full border-collapse text-caption tabular-nums">
      <caption className="sr-only">{heading}</caption>
      <thead>
        <tr>
          <th scope="col" className={header}>
            {axis === "dates" ? t.components.historyDate : t.components.chartGroup}
          </th>
          {data.series.map(({ unit }) => (
            <th key={unit} scope="col" className={header}>
              {unit.toUpperCase() || t.components.historyValue}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.keys.map((key, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- two points can share a day
          <tr key={i} className="border-t border-border">
            <th scope="row" className="py-1.5 pr-3 text-left font-normal wrap-anywhere">
              {columnLabel(axis, key, months)}
            </th>
            {data.series.map(({ unit, values }) => (
              <td key={unit} className="py-1.5 pr-3 font-semibold wrap-anywhere">
                {values[i] ? formatResult(values[i], locale) : "—"}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A chart's card: a plot for each scale of `data`, with the same figures as a table, which a
 * screen reader always has and the toggle shows in the plots' place. `said` stands instead of
 * them (loading, a failure, nothing shared).
 */
export function ChartCard({
  heading,
  kind,
  axis,
  data,
  said,
  nested,
}: {
  heading: string;
  kind: ChartKind;
  axis: ChartAxis;
  data: ChartData | null;
  said?: ReactNode;
  nested: boolean;
}) {
  const [table, setTable] = useState(false);
  const drawn = !said && data !== null && data.series.length > 0;
  const months = data?.by === "month";
  const latest = axis === "dates" || months;
  return (
    <section
      data-slot="pad-chart"
      aria-label={t.components.chartRegion(heading)}
      className={cn(CARD_SURFACE, "flex-col gap-2 text-left", !nested && "my-3")}
    >
      <div className="flex items-center justify-between gap-x-3">
        <span className="min-w-0 text-label font-semibold tracking-wider wrap-anywhere text-muted-foreground uppercase">
          {heading}
        </span>
        {drawn && (
          <Toggle size="sm" value={table} onValueChange={setTable}>
            <TableIcon aria-hidden />
            {t.components.chartTable}
          </Toggle>
        )}
      </div>
      {said ||
        (data === null ? (
          <Loading shape="figure" />
        ) : !drawn ? (
          <Said>{t.components.chartEmpty}</Said>
        ) : (
          <>
            {!table &&
              data.series.map((series) => {
                // Time keeps its gaps; a name with nothing in this currency takes no room.
                const plotted = latest
                  ? { keys: data.keys, series }
                  : figuresOnly(data.keys, series);
                const code = series.unit.toUpperCase();
                return (
                  <div key={series.unit} className="flex flex-col">
                    {data.series.length > 1 && (
                      <span className="text-xs text-muted-foreground">
                        {code || t.components.historyValue}
                      </span>
                    )}
                    <ChartPlot
                      kind={kind}
                      name={[heading, code].filter(Boolean).join(", ")}
                      labels={plotted.keys.map((key) =>
                        columnLabel(axis, key, months, { sameYear: inOneYear(plotted.keys) }),
                      )}
                      series={plotted.series}
                      latest={latest}
                    />
                  </div>
                );
              })}
            <section
              aria-label={
                table ? [heading, t.components.chartTable].filter(Boolean).join(", ") : undefined
              }
              // Shown, it scrolls, so it has to be reachable by keyboard.
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll area has to take focus
              tabIndex={table ? 0 : undefined}
              className={table ? "max-h-80 overflow-auto" : "sr-only"}
            >
              <ChartTable heading={heading} axis={axis} data={data} />
            </section>
          </>
        ))}
    </section>
  );
}
