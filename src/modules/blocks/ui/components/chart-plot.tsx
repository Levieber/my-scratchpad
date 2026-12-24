import type { CSSProperties } from "react";

import {
  type ChartKind,
  chartScale,
  type ChartSeries,
  numberOf,
} from "@/modules/blocks/domain/chart";
import type { FormulaResult } from "@/modules/formulas/domain/formula";
import { locale } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

// A column per key, at least as wide as its longest figure: the chart scrolls rather than clip
// one, and a name too long for its column is cut short (the table says it whole).
const columns = (count: number, chars: number): CSSProperties => ({
  gridTemplateColumns: `repeat(${count}, minmax(${chars + 0.5}ch, 1fr))`,
});

/** A figure in the few characters a column has room for; the table holds it exactly. */
function shortFigure(value: FormulaResult) {
  const n = numberOf(value);
  const size = Math.abs(n);
  const options: Intl.NumberFormatOptions = {
    notation: "compact",
    minimumFractionDigits: 0,
    maximumFractionDigits: size >= 10 && size < 1000 ? 0 : 2,
  };
  if (value.type === "money") {
    options.style = "currency";
    options.currency = value.amounts[0]!.currency.toUpperCase();
  }
  return new Intl.NumberFormat(locale, options).format(n);
}

const percent = (n: number) => `${n}%`;

/** Each run of points with no gap between, as an SVG `points` list over a 100 by 100 box. */
function segments(places: readonly (number | null)[]) {
  const runs: string[][] = [[]];
  for (const [i, place] of places.entries())
    if (place === null) runs.push([]);
    else runs.at(-1)!.push(`${((i + 0.5) / places.length) * 100},${100 - place}`);
  return runs.filter((r) => r.length > 1).map((r) => r.join(" "));
}

function Mark({
  kind,
  at,
  zero,
  text,
}: {
  kind: ChartKind;
  at: number;
  zero: number;
  text: string;
}) {
  const below = kind === "bar" && at < zero;
  return (
    <>
      {kind === "bar" ? (
        <span
          className="absolute inset-x-1 mx-auto max-w-16 rounded-sm bg-primary"
          style={{ bottom: percent(Math.min(at, zero)), height: percent(Math.abs(at - zero)) }}
        />
      ) : (
        <span
          className="absolute left-1/2 size-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-primary"
          style={{ bottom: percent(at) }}
        />
      )}
      <span
        className={cn(
          "absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-muted-foreground",
          // A line may cross its own labels, so they sit on the card's color.
          kind === "line" && "rounded-sm bg-background px-0.5",
        )}
        style={
          below
            ? { top: `calc(${100 - at}% + 2px)` }
            : { bottom: `calc(${at}% + ${kind === "line" ? 6 : 2}px)` }
        }
      >
        {text}
      </span>
    </>
  );
}

// Held still between renders, so it runs once: a time series opens at its latest end.
const toEnd = (element: HTMLElement | null) => {
  if (element) element.scrollLeft = element.scrollWidth;
};

/** One series drawn. Its figures are read from the chart's table, so the marks say nothing. */
export function ChartPlot({
  kind,
  name,
  labels,
  series,
  latest,
}: {
  kind: ChartKind;
  name: string;
  /** What each column stands for. */
  labels: readonly string[];
  series: ChartSeries;
  /** Whether the columns run forward in time, so the end matters most. */
  latest: boolean;
}) {
  const figures = series.values.filter((v): v is FormulaResult => v !== null);
  const scale = chartScale(figures.map(numberOf), kind === "bar");
  const places = series.values.map((v) => (v === null ? null : scale(numberOf(v))));
  const texts = series.values.map((v) => (v === null ? "" : shortFigure(v)));
  const grid = columns(labels.length, Math.max(...texts.map((x) => x.length)));
  const zero = kind === "bar" ? scale(0) : 0;
  return (
    <section
      ref={latest ? toEnd : null}
      data-slot="pad-plot"
      aria-label={name}
      // Scrollable by keyboard when its columns don't fit.
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll area has to take focus
      tabIndex={0}
      className="overflow-x-auto"
    >
      <div aria-hidden="true" className="w-min min-w-full text-xs tabular-nums">
        <div className="py-5">
          <div className="relative h-36">
            <div className="absolute inset-0 flex flex-col justify-between">
              {[0, 1, 2, 3].map((line) => (
                <span key={line} className="border-t border-border" />
              ))}
            </div>
            {kind === "line" && (
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 size-full overflow-visible text-primary"
              >
                {segments(places).map((points) => (
                  <polyline
                    key={points}
                    points={points}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
            )}
            <div className="absolute inset-0 grid" style={grid}>
              {places.map((at, i) => (
                // oxlint-disable-next-line react/no-array-index-key -- two points can share a day
                <span key={i} className="relative">
                  {at !== null && <Mark kind={kind} at={at} zero={zero} text={texts[i]!} />}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="grid text-center text-foreground" style={grid}>
          {labels.map((label, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- two points can share a day
            <span key={i} className="truncate px-0.5" title={label}>
              {label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
