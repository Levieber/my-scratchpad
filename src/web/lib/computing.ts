// What a view's `inputs` and `formulas` options ask of the server, and what a note answers with
// (`computed`): pure, so the layouts and the pickers share one reading of them (shared/formula.ts
// is the language itself).
import type { ListedNote } from "@/shared/domain";
import { formatResult, type FormulaResult, inputParams, parseInput } from "@/shared/formula";
import {
  highlightFormulaLines,
  readFormulaLines,
  readHighlightRules,
  readInputLines,
} from "@/shared/layouts";

/** The `formula=` and `input=` of a view's options; none for a view that computes nothing. */
export type Computing = { formula: string[]; input: string[] };

export const NO_COMPUTING: Computing = { formula: [], input: [] };

export function computingOf(options: { get: (name: string) => unknown }): Computing {
  // The hidden formulas of formula highlight rules are computed with the view's own.
  const formula = [
    ...readFormulaLines(options.get("formulas")),
    ...highlightFormulaLines(readHighlightRules(options.get("highlight"))),
  ];
  return formula.length
    ? { formula, input: inputParams(readInputLines(options.get("inputs"))) }
    : NO_COMPUTING;
}

/** `search` with a view's totals, formulas and inputs appended as the API takes them. */
export function withComputing(
  search: URLSearchParams,
  {
    formula = [],
    input = [],
    total = [],
  }: Partial<Record<"formula" | "input" | "total", readonly string[] | undefined>>,
) {
  for (const line of total) search.append("total", line);
  for (const line of formula) search.append("formula", line);
  for (const value of input) search.append("input", value);
  return search;
}

/** The names a view's formulas give, in order: what its `properties` can list as columns. */
export const formulaNames = (stored: unknown): string[] =>
  readFormulaLines(stored).flatMap((line) => {
    const [, name] = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/.exec(line) ?? [];
    return name ? [name.toLowerCase()] : [];
  });

/** What a note's formula came to, as the list answered it; undefined when it didn't. */
export const computedOf = (note: object, name: string): FormulaResult | undefined =>
  (note as ListedNote).computed?.[name];

/** A computed value as a person reads it in a cell, and what kind of value it is. */
export function formatComputed(value: FormulaResult, locale?: string) {
  if (value.type === "none") return null;
  const text = formatResult(value, locale);
  const kind =
    value.type === "money" || value.type === "number"
      ? ("number" as const)
      : value.type === "date"
        ? ("date" as const)
        : ("text" as const);
  return { text, kind };
}

/** An input line as its parts, or null when it doesn't read. */
export function readInput(line: string) {
  try {
    return parseInput(line);
  } catch {
    return null;
  }
}

/** `line` with its value replaced: what saving an edited field stores in the view. */
export function withInputValue(line: string, value: string): string {
  const input = readInput(line);
  return input ? `${input.name} | ${input.label} | ${input.type} | ${value.trim()}` : line;
}
