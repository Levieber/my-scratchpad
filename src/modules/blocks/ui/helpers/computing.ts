import { inputLine, type PadInputData } from "@/modules/blocks/domain/components";
import {
  formatResult,
  type FormulaResult,
  HISTORY_FIELDS,
  inputParams,
} from "@/modules/formulas/domain/formula";
import {
  highlightFormulaLines,
  readFormulaLines,
  readHighlightRules,
} from "@/modules/views/domain/layouts";
// What a view's `formulas` option and its note's `pad-input` values ask of the server, and what a note answers with
// (`computed`): pure, so the layouts and the pickers share one reading of them (formulas/domain/formula.ts
// is the language itself).
import type { ListedNote } from "@/shared/domain/domain";

/**
 * The `formula=` and `input=` of a view's options, none for a view that computes nothing, and
 * `this=`, the note its block is in.
 */
export type Computing = { formula: string[]; input: string[]; this?: string | undefined };

export const NO_COMPUTING: Computing = { formula: [], input: [] };

/**
 * `host` when a line names it, `history("this", …)`: sent only then, so that the same block in
 * two notes is otherwise one read.
 */
export const hostFor = (lines: readonly string[], host: string | undefined) =>
  lines.some((line) => /\bhistory\s*\(\s*"this"/i.test(line)) ? host : undefined;

/** What a view's options ask for, with the `pad-input` values of the note it is read in. */
export function computingOf(
  options: { get: (name: string) => unknown },
  inputs: readonly PadInputData[] = [],
  host?: string,
): Computing {
  // The hidden formulas of formula highlight rules are computed with the view's own.
  const formula = [
    ...readFormulaLines(options.get("formulas")),
    ...highlightFormulaLines(readHighlightRules(options.get("highlight"))),
  ];
  return formula.length
    ? { formula, input: inputParams(inputs.map(inputLine)), this: hostFor(formula, host) }
    : NO_COMPUTING;
}

/** `search` with a view's totals, formulas and inputs appended as the API takes them. */
export function withComputing(
  search: URLSearchParams,
  {
    formula = [],
    input = [],
    total = [],
    this: host,
  }: Partial<Record<"formula" | "input" | "total", readonly string[] | undefined>> & {
    this?: string | undefined;
  },
) {
  if (host) search.set("this", host);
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

/**
 * The names a view's formulas read that are neither one of their own, a property in use nor a
 * function: values only a note's `pad-input` can give, so the main list has none for them.
 */
export function noteOnlyNames(lines: readonly string[], properties: ReadonlySet<string>): string[] {
  const own = new Set(formulaNames(lines));
  const found = lines.flatMap((line) => {
    // A `history()`'s expression names the fields of its rows, which no input gives.
    const fields: readonly string[] = /\bhistory\s*\(/i.test(line) ? HISTORY_FIELDS : [];
    const expr = line.replace(/"[^"]*"/g, "").replace(/^\s*[A-Za-z_]\w*\s*=(?!=)/, "");
    return [...expr.matchAll(/[A-Za-z_]\w*(?!\w)(?!\s*\()(?<![.:]\w*)/g)]
      .map((m) => m[0].toLowerCase())
      .filter((name) => !fields.includes(name));
  });
  return [...new Set(found)].filter((n) => !own.has(n) && !properties.has(n) && !WORDS.has(n));
}

// Words of the language that read as a name: the sides of `match:` and the like.
const WORDS = new Set(["match", "true", "false", "and", "or", "not"]);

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
