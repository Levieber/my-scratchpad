// What a `pad-chart` plots, from a total's groups or a property's history: the PWA and its shared
// pages draw the same series.
import type { FormulaResult, TotalsAnswer } from "@/modules/formulas/domain/formula";
import { readValue } from "@/modules/properties/domain/properties";

export const CHART_KINDS = ["bar", "line"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

/** One scale's figures: plain numbers (`unit` is `""`) or one currency's, never both. */
export type ChartSeries = { unit: string; values: (FormulaResult | null)[] };

/** Every series has a value, or a gap (null), at each of `keys`. */
export type ChartData = {
  keys: (string | null)[];
  series: ChartSeries[];
  /** How a total's groups were made. */
  by?: TotalsAnswer["by"];
};

/** A figure's parts by unit, each a result of its own; a date or a text has none to plot. */
function partsOf(value: FormulaResult | undefined): [string, FormulaResult][] {
  if (value?.type === "number") return [["", value]];
  if (value?.type !== "money") return [];
  return value.amounts.map((a) => [a.currency, { type: "money", amounts: [a] }]);
}

type Point = { key: string | null; value: FormulaResult | undefined };

/** `emptyZero`: among money, a plain zero is a total that found nothing to add, not a figure. */
function chartOf(points: Point[], emptyZero = false): ChartData {
  const parts = points.map((p) => new Map(partsOf(p.value)));
  const units = [...new Set(parts.flatMap((p) => [...p.keys()]))];
  const scales = units.filter(
    (unit) =>
      !emptyZero ||
      unit !== "" ||
      units.length === 1 ||
      parts.some((p) => {
        const value = p.get("");
        return value !== undefined && numberOf(value) !== 0;
      }),
  );
  return {
    keys: points.map((p) => p.key),
    series: scales.toSorted().map((unit) => ({
      unit,
      values: parts.map((p) => p.get(unit) ?? null),
    })),
  };
}

/** `series` without its gaps, for columns that are names rather than moments. */
export function figuresOnly(keys: ChartData["keys"], series: ChartSeries) {
  const held = series.values.flatMap((value, i) => (value === null ? [] : [i]));
  return {
    keys: held.map((i) => keys[i]!),
    series: { unit: series.unit, values: held.map((i) => series.values[i]!) },
  };
}

/** The height of a figure's mark. */
export const numberOf = (value: FormulaResult) =>
  value.type === "number"
    ? value.number
    : value.type === "money"
      ? Number(value.amounts[0]?.amount ?? 0)
      : 0;

/** The groups of a one-total answer, their keys ascending so months run forward, none last. */
export function chartOfTotals(answer: TotalsAnswer): ChartData {
  const groups = answer.groups.toSorted((a, b) => {
    if (a.key === null || b.key === null) return Number(a.key === null) - Number(b.key === null);
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
  const data = chartOf(
    groups.map((g) => ({ key: g.key, value: g.totals[0]?.value })),
    true,
  );
  return answer.by ? { ...data, by: answer.by } : data;
}

function figureOf(raw: string | null): FormulaResult | undefined {
  if (raw === null) return undefined;
  const value = readValue(raw);
  if (value.type === "number") return { type: "number", number: value.number };
  if (value.type !== "money") return undefined;
  return { type: "money", amounts: [{ currency: value.currency, amount: raw.slice(3) }] };
}

/** A property's changes, given newest first as the API orders them, plotted oldest first. */
export const chartOfHistory = (rows: readonly { value: string | null; date: string }[]) =>
  chartOf(rows.toReversed().map((r) => ({ key: r.date, value: figureOf(r.value) })));

/**
 * Where a value sits in the plot, 0 (bottom) to 100. Bars grow from zero, so it is always in
 * their scale; a line shows the shape of its own range, with room above and below.
 */
export function chartScale(values: readonly number[], fromZero: boolean) {
  let low = values.reduce((a, b) => Math.min(a, b), fromZero ? 0 : Infinity);
  let high = values.reduce((a, b) => Math.max(a, b), fromZero ? 0 : -Infinity);
  if (high === low) {
    if (!fromZero) low -= Math.abs(low) || 1;
    high += Math.abs(high) || 1;
  } else if (!fromZero) {
    const room = (high - low) / 10;
    low -= room;
    high += room;
  }
  return (value: number) => Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
}
