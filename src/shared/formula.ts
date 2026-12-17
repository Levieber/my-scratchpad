/**
 * Formulas: the small expression language behind a view's totals (`Spent = abs(sum(amount))`)
 * and its per-note values (`days_left = days(today(), due)`), written once for the server, the
 * PWA, `pad` and MCP. It is a safe language, not scripts: no names but properties, the view's
 * inputs, its other formulas and the functions below, nothing that reaches the network or the
 * DOM, and no clock of its own: the day is handed in (`Context.today`), so it may run on a shared
 * page and a test can fix it. docs/formulas.md says what it reads.
 *
 * Money is counted in whole minor units of its currency (BigInt, the exponent of ISO 4217), so a
 * sum never drifts the way floats do, and currencies never convert: adding two is an error.
 *
 * Additive only, like the markdown dialect: a new function or operator gets the next
 * FORMULAS_VERSION; the meaning of what exists never changes.
 */

import type { PropertyChange } from "./domain";
import { addDays, currencyCodes, propertyName, rawValue, relativeDays } from "./properties";
import { nextOnOrAfter, parseCycle } from "./recurrence";

export const FORMULAS_VERSION = 4;

/** A note as a formula reads it: its tags are its properties, its id its place in an order. */
export type Row = { readonly tags: readonly string[]; readonly id?: string | number };

/** Where in the formula's text something is: the characters `start` up to `end`. */
export type Span = { start: number; end: number };

export class FormulaError extends Error {
  readonly span: Span;
  constructor(message: string, span: Span) {
    super(message);
    this.span = { start: span.start, end: span.end };
    this.name = "FormulaError";
  }
  /** Where the error is, for an editor to point at, and what it says. */
  get position() {
    return this.span.start;
  }
}

export type Expr = Span &
  (
    | { t: "num"; value: number }
    | { t: "str"; value: string }
    | { t: "money"; currency: string; amount: string }
    | { t: "prop"; name: string }
    | { t: "neg"; arg: Expr }
    | { t: "bin"; op: BinOp; left: Expr; right: Expr }
    | { t: "call"; name: string; args: Expr[]; match?: string }
  );

type BinOp = "+" | "-" | "*" | "/" | "<" | "<=" | ">" | ">=" | "==" | "!=";

// ---------------------------------------------------------------- money, in minor units

const EXPONENT_0 = new Set(
  "bif clp djf gnf isk jpy kmf krw pyg rwf ugx uyi vnd vuv xaf xof xpf".split(" "),
);
const EXPONENT_3 = new Set("bhd iqd jod kwd lyd omr tnd".split(" "));
const EXPONENT_4 = new Set("clf uyw".split(" "));

/** Digits after the decimal point of a currency's minor unit (ISO 4217). */
export const exponentOf = (currency: string) =>
  EXPONENT_0.has(currency) ? 0 : EXPONENT_3.has(currency) ? 3 : EXPONENT_4.has(currency) ? 4 : 2;

const CURRENCIES = new Set(currencyCodes);
const TEN = 10n;

/** `a / b` rounded to the nearest whole, halves away from zero. */
function roundDiv(a: bigint, b: bigint): bigint {
  const negative = a < 0n !== b < 0n;
  const x = a < 0n ? -a : a;
  const y = b < 0n ? -b : b;
  const q = (2n * x + y) / (2n * y);
  return negative ? -q : q;
}

/** A decimal text (`-42.50`) in minor units of `currency`, rounded where it has more digits. */
export function minorOf(amount: string, currency: string): bigint {
  const negative = amount.startsWith("-");
  const [whole = "0", fraction = ""] = (negative ? amount.slice(1) : amount).split(".");
  const exponent = exponentOf(currency);
  let minor =
    BigInt(whole) * TEN ** BigInt(exponent) +
    BigInt(fraction.slice(0, exponent).padEnd(exponent, "0") || "0");
  if (fraction.length > exponent && fraction.charCodeAt(exponent) >= 53) minor += 1n;
  return negative ? -minor : minor;
}

/** Minor units as a plain decimal text: `-124000` in brl is `-1240.00`. */
export function decimalOf(minor: bigint, currency: string): string {
  const exponent = exponentOf(currency);
  const digits = (minor < 0n ? -minor : minor).toString().padStart(exponent + 1, "0");
  const whole = digits.slice(0, digits.length - exponent);
  const fraction = digits.slice(digits.length - exponent);
  return `${minor < 0n ? "-" : ""}${whole}${exponent ? `.${fraction}` : ""}`;
}

const SCALE = 1_000_000_000n;
/** Money times a number, exactly to the minor unit (the number to nine decimals). */
const scaled = (minor: bigint, factor: number, span: Span) => {
  if (!Number.isFinite(factor)) throw new FormulaError("The number is too large", span);
  return roundDiv(minor * BigInt(Math.round(factor * 1e9)), SCALE);
};

/** Money divided by a number, exactly to the minor unit: never through `1 / divisor`, which drifts. */
const divided = (minor: bigint, divisor: number, span: Span) => {
  if (!Number.isFinite(divisor)) throw new FormulaError("The number is too large", span);
  const scaledDivisor = BigInt(Math.round(divisor * 1e9));
  if (scaledDivisor === 0n) throw new FormulaError("The number is too small to divide by", span);
  return roundDiv(minor * SCALE, scaledDivisor);
};

// ---------------------------------------------------------------- values

type Money = ReadonlyMap<string, bigint>;
type V =
  | { k: "num"; n: number }
  | { k: "money"; m: Money }
  | { k: "date"; d: string }
  | { k: "text"; s: string }
  | { k: "bool"; b: boolean }
  | null;

/** What a total shows, as the API answers it: the same in every client. */
export type FormulaResult =
  | { type: "number"; number: number }
  /** One figure for each currency, never converted; `amount` is a decimal text, exact. */
  | { type: "money"; amounts: { currency: string; amount: string }[] }
  | { type: "date"; date: string }
  | { type: "text"; text: string }
  | { type: "none" };

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const money = (entries: Iterable<[string, bigint]>): V => ({ k: "money", m: new Map(entries) });

/** A float cleaned of the noise sums of decimals leave (`0.30000000000000004`). */
const tidy = (n: number) => Number(n.toPrecision(12));

export function toResult(value: V): FormulaResult {
  if (value === null) return { type: "none" };
  if (value.k === "num") return { type: "number", number: tidy(value.n) };
  if (value.k === "date") return { type: "date", date: value.d };
  if (value.k === "text") return { type: "text", text: value.s };
  if (value.k === "bool") return { type: "text", text: String(value.b) };
  return {
    type: "money",
    amounts: [...value.m]
      .toSorted(([a], [b]) => order(a, b))
      .map(([currency, minor]) => ({ currency, amount: decimalOf(minor, currency) })),
  };
}

/** A result as a person reads it: `R$ -1.240,00 · US$ 35,00`, in `locale`. */
export function formatResult(result: FormulaResult, locale?: string): string {
  if (result.type === "none") return "—";
  if (result.type === "number")
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(result.number);
  if (result.type === "date") return result.date;
  if (result.type === "text") return result.text;
  if (!result.amounts.length) return "0";
  return result.amounts
    .map(({ currency, amount }) => {
      const digits = exponentOf(currency);
      try {
        return new Intl.NumberFormat(locale, {
          style: "currency",
          currency: currency.toUpperCase(),
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(Number(amount));
      } catch {
        return `${amount} ${currency.toUpperCase()}`;
      }
    })
    .join(" · ");
}

// ---------------------------------------------------------------- reading

type Token = Span & { kind: "num" | "str" | "id" | "op" | "eof"; text: string };

const OPERATORS = ["<=", ">=", "==", "!=", "+", "-", "*", "/", "(", ")", ",", ":", "<", ">"];

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < source.length) {
    const rest = source.slice(at);
    const space = /^\s+/.exec(rest);
    if (space) {
      at += space[0].length;
      continue;
    }
    const number = /^\d+(?:\.\d+)?/.exec(rest);
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
    const quoted = /^"((?:[^"\\]|\\.)*)"/.exec(rest);
    const named = /^`([^`]+)`/.exec(rest);
    const op = OPERATORS.find((o) => rest.startsWith(o));
    const span = (length: number) => ({ start: at, end: at + length });
    if (number) tokens.push({ kind: "num", text: number[0], ...span(number[0].length) });
    else if (id) tokens.push({ kind: "id", text: id[0].toLowerCase(), ...span(id[0].length) });
    else if (quoted)
      tokens.push({
        kind: "str",
        text: quoted[1]!.replace(/\\(.)/g, "$1"),
        ...span(quoted[0].length),
      });
    else if (named)
      tokens.push({ kind: "id", text: named[1]!.toLowerCase(), ...span(named[0].length) });
    else if (op) tokens.push({ kind: "op", text: op, ...span(op.length) });
    else if (rest.startsWith('"')) throw new FormulaError("The text is never closed", span(1));
    else if (rest.startsWith("="))
      throw new FormulaError("Use == to compare, or name a total with `Name = formula`", span(1));
    else throw new FormulaError(`Unexpected "${rest[0]}"`, span(1));
    at = tokens.at(-1)!.end;
  }
  tokens.push({ kind: "eof", text: "", start: source.length, end: source.length });
  return tokens;
}

/** The functions, each with how many arguments it takes. */
const FUNCTIONS = {
  sum: [1, 1],
  avg: [1, 1],
  min: [1, 1],
  max: [1, 1],
  count: [0, 1],
  round: [2, 2],
  abs: [1, 1],
  percent: [2, 2],
  if: [2, 3],
  whole: [1, 1],
  total: [2, 2],
  // Since version 2.
  currency: [1, 1],
  number: [1, 1],
  money: [2, 2],
  today: [0, 0],
  date: [1, 1],
  days: [2, 2],
  months: [2, 2],
  sqrt: [1, 1],
  pow: [2, 2],
  iferror: [2, 2],
  periods: [3, 3],
  contains: [2, 2],
  same: [2, 2],
  next: [2, 2],
  // Since version 3.
  running_sum: [1, 2],
  // Since version 4.
  history_first: [1, 1],
  history_prev: [1, 1],
  history_at: [2, 2],
  history_count: [1, 1],
  history_distinct: [1, 1],
  history: [3, 3],
} as const satisfies Record<string, readonly [number, number]>;

type FunctionName = keyof typeof FUNCTIONS;
const AGGREGATES = new Set<string>(["sum", "avg", "min", "max", "count"]);
/** Reads one note's own past: its first argument is a property's name, never a value. */
const OWN_HISTORY = new Set<string>([
  "history_first",
  "history_prev",
  "history_at",
  "history_count",
  "history_distinct",
]);
/** What a row of `history()` holds. */
export const HISTORY_FIELDS = ["value", "delta", "date"] as const;
const isFunction = (name: string): name is FunctionName => Object.hasOwn(FUNCTIONS, name);

class Reader {
  private at = 0;
  constructor(private readonly tokens: Token[]) {}

  private get here() {
    return this.tokens[this.at]!;
  }
  private take() {
    return this.tokens[this.at++]!;
  }
  private is(text: string) {
    return this.here.kind === "op" && this.here.text === text;
  }
  private expect(text: string) {
    if (!this.is(text)) {
      const found = this.here.kind === "eof" ? "the end" : `"${this.here.text}"`;
      throw new FormulaError(`Expected "${text}" but found ${found}`, this.here);
    }
    return this.take();
  }

  formula(): Expr {
    const expr = this.compare();
    if (this.here.kind !== "eof")
      throw new FormulaError(`Unexpected "${this.here.text}"`, this.here);
    return expr;
  }

  private compare(): Expr {
    const left = this.add();
    const token = this.here;
    if (token.kind === "op" && ["<", "<=", ">", ">=", "==", "!="].includes(token.text)) {
      this.take();
      const right = this.add();
      return { t: "bin", op: token.text as BinOp, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  private add(): Expr {
    let left = this.multiply();
    while (this.is("+") || this.is("-")) {
      const op = this.take().text as BinOp;
      const right = this.multiply();
      left = { t: "bin", op, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  private multiply(): Expr {
    let left = this.unary();
    while (this.is("*") || this.is("/")) {
      const op = this.take().text as BinOp;
      const right = this.unary();
      left = { t: "bin", op, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  private unary(): Expr {
    if (this.is("-")) {
      const sign = this.take();
      const arg = this.unary();
      return { t: "neg", arg, start: sign.start, end: arg.end };
    }
    return this.primary();
  }

  private primary(): Expr {
    const token = this.take();
    const span = { start: token.start, end: token.end };
    if (token.kind === "num") return { t: "num", value: Number(token.text), ...span };
    if (token.kind === "str") return { t: "str", value: token.text, ...span };
    if (token.kind === "op" && token.text === "(") {
      const inner = this.compare();
      this.expect(")");
      return inner;
    }
    if (token.kind !== "id") {
      const found = token.kind === "eof" ? "the end" : `"${token.text}"`;
      throw new FormulaError(`Expected a value but found ${found}`, token);
    }
    if (this.is("(")) return this.call(token);
    const next = this.here;
    if (next.kind === "num" && CURRENCIES.has(token.text))
      return {
        t: "money",
        currency: token.text,
        amount: this.take().text,
        start: token.start,
        end: next.end,
      };
    return { t: "prop", name: token.text, start: token.start, end: token.end };
  }

  private call(name: Token): Expr {
    this.expect("(");
    const args: Expr[] = [];
    let match: string | undefined;
    while (!this.is(")")) {
      if (args.length || match !== undefined) this.expect(",");
      const label = this.here;
      if (label.kind === "id" && this.tokens[this.at + 1]?.text === ":") {
        if (name.text !== "total" || label.text !== "match")
          throw new FormulaError(`${name.text}() has no "${label.text}:" option`, label);
        this.take();
        this.take();
        const value = this.take();
        if (value.kind !== "str" && value.kind !== "id")
          throw new FormulaError("match: names a property, as text", value);
        match = value.text.toLowerCase();
      } else args.push(this.compare());
    }
    const close = this.expect(")");
    const span = { start: name.start, end: close.end };
    if (!isFunction(name.text)) throw new FormulaError(`There is no function "${name.text}"`, name);
    const [least, most] = FUNCTIONS[name.text];
    if (args.length < least || args.length > most)
      throw new FormulaError(
        `${name.text}() takes ${least === most ? least : `${least} to ${most}`} argument${most === 1 ? "" : "s"}, not ${args.length}`,
        span,
      );
    if (name.text === "total" && args[0]!.t !== "str")
      throw new FormulaError("total() starts with the search, written as text", args[0]!);
    if (OWN_HISTORY.has(name.text) && args[0]!.t !== "prop")
      throw new FormulaError(`${name.text}() takes a property's name`, args[0]!);
    if (name.text === "history") {
      const [from, property] = args;
      if (from!.t !== "str")
        throw new FormulaError("history() starts with the note, written as text", from!);
      if (property!.t !== "str" || propertyName(property!.value) === null)
        throw new FormulaError(
          'history() names the property second, as text without ":"',
          property!,
        );
    }
    return { t: "call", name: name.text, args, ...(match !== undefined && { match }), ...span };
  }
}

/** Where a call can't be: inside an aggregate's argument, a cross-search total or a history(). */
type Inside = { row?: boolean; total?: boolean; whole?: boolean; history?: boolean };

/** Why a call named `name` can't be where `inside` says, or null. */
function misplaced(name: string, inside: Inside): string | null {
  if (name === "history") {
    if (inside.total || inside.history)
      return "history() can't be inside total() or another history()";
    return inside.row ? "history() can't be inside an aggregate" : null;
  }
  if (inside.history && (name === "total" || name === "whole" || OWN_HISTORY.has(name)))
    return `${name}() can't be inside history()`;
  if (AGGREGATES.has(name) && inside.row) return `${name}() can't be inside another aggregate`;
  if ((name === "total" || name === "whole") && inside.row)
    return `${name}() can't be inside an aggregate`;
  if (name === "total" && inside.total) return "total() can't be inside another total()";
  if (name === "running_sum" && (inside.row || inside.total || inside.whole || inside.history))
    return "running_sum() can't be inside an aggregate, whole(), total() or another running_sum()";
  return null;
}

function validate(expr: Expr, inside: Inside = {}): void {
  if (expr.t === "bin") {
    validate(expr.left, inside);
    validate(expr.right, inside);
  } else if (expr.t === "neg") validate(expr.arg, inside);
  else if (expr.t === "call") {
    const refusal = misplaced(expr.name, inside);
    if (refusal) throw new FormulaError(refusal, expr);
    const within = {
      row: inside.row || AGGREGATES.has(expr.name) || expr.name === "running_sum",
      total: inside.total || expr.name === "total",
      whole: inside.whole || expr.name === "whole",
      history: inside.history || expr.name === "history",
    };
    for (const arg of valueArgs(expr)) validate(arg, within);
  }
}

/** The arguments a call evaluates: not the search, note or property names it is written with. */
function valueArgs(expr: Expr & { t: "call" }): Expr[] {
  if (expr.name === "history") return expr.args.slice(2);
  if (expr.name === "total" || OWN_HISTORY.has(expr.name)) return expr.args.slice(1);
  return expr.args;
}

/** A formula's text as a tree, or a FormulaError saying where it is wrong. */
export function parseFormula(source: string): Expr {
  try {
    const expr = new Reader(tokenize(source)).formula();
    validate(expr);
    return expr;
  } catch (error) {
    // Thousands of nested parentheses overflow the stack: a formula that doesn't read, not a crash.
    if (error instanceof RangeError)
      throw new FormulaError("The formula is nested too deeply", { start: 0, end: source.length });
    throw error;
  }
}

/** A named total as a view stores it: `Spent = abs(sum(amount))`, or just the formula. */
export type Total = { name: string; source: string; offset: number; expr: Expr };

/**
 * One line of a view's `totals`: `Name = formula`, the name being the formula itself when it
 * has none. Errors point into `line`.
 */
export function parseTotal(line: string): Total {
  const named = /^(\s*)([^=<>!()+*/,:"`-][^=<>!()+*/,:"`]*?)\s*=(?!=)\s*/.exec(line);
  const name = named ? named[2]! : line.trim();
  const offset = named ? named[0].length : 0;
  const source = line.slice(offset);
  try {
    return { name, source, offset, expr: parseFormula(source) };
  } catch (error) {
    if (error instanceof FormulaError)
      throw new FormulaError(error.message, {
        start: error.span.start + offset,
        end: error.span.end + offset,
      });
    throw error;
  }
}

/** The formula as text that reads back as the same tree (parentheses only where needed). */
export function printFormula(expr: Expr, outer = 0): string {
  const precedence = (e: Expr) =>
    e.t === "bin"
      ? { "<": 1, "<=": 1, ">": 1, ">=": 1, "==": 1, "!=": 1, "+": 2, "-": 2, "*": 3, "/": 3 }[e.op]
      : 5;
  const body = (() => {
    if (expr.t === "num") return String(expr.value);
    if (expr.t === "str") return `"${expr.value.replace(/["\\]/g, "\\$&")}"`;
    if (expr.t === "money") return `${expr.currency} ${expr.amount}`;
    if (expr.t === "prop")
      return /^[a-z_][a-z0-9_]*$/.test(expr.name) ? expr.name : `\`${expr.name}\``;
    if (expr.t === "neg") return `-${printFormula(expr.arg, 4)}`;
    if (expr.t === "bin") {
      const mine = precedence(expr);
      // A comparison doesn't chain, so one inside another is always parenthesised.
      const left = mine === 1 ? mine + 1 : mine;
      return `${printFormula(expr.left, left)} ${expr.op} ${printFormula(expr.right, mine + 1)}`;
    }
    const args = expr.args.map((a) => printFormula(a));
    if (expr.match !== undefined) args.push(`match: "${expr.match}"`);
    return `${expr.name}(${args.join(", ")})`;
  })();
  return precedence(expr) < outer ? `(${body})` : body;
}

/** Every call in a formula, outer ones first. */
function forEachCall(expr: Expr, visit: (call: Expr & { t: "call" }) => void) {
  if (expr.t === "bin") [expr.left, expr.right].forEach((e) => forEachCall(e, visit));
  else if (expr.t === "neg") forEachCall(expr.arg, visit);
  else if (expr.t === "call") {
    visit(expr);
    expr.args.forEach((e) => forEachCall(e, visit));
  }
}

/** The searches a formula's `total(query, …)` reads, for a server to fetch before evaluating. */
export function searchesOf(expr: Expr): string[] {
  const found = new Set<string>();
  forEachCall(expr, ({ name, args: [first] }) => {
    if (name === "total" && first?.t === "str") found.add(first.value);
  });
  return [...found];
}

/**
 * Whether what formula or total lines come to depends on the request's time zone and day: they
 * read today, or date a property's past. A client then sends its zone, and a poll's version
 * holds the day.
 */
export const readsDay = (lines: readonly string[]) =>
  lines.some((line) => /\b(today|next|history(_[a-z]+)?)\s*\(/i.test(line));

/** A past a formula reads: of each note it is worked out for (`from: null`), or of one it names. */
export type HistoryRequest = { from: string | null; property: string };

/** Every history a formula reads, for a server to fetch before evaluating. */
export function historyRequestsOf(expr: Expr): HistoryRequest[] {
  const found = new Map<string, HistoryRequest>();
  const add = (from: string | null, property: string) =>
    found.set(JSON.stringify([from, property]), { from, property });
  forEachCall(expr, ({ name, args: [first, second] }) => {
    if (OWN_HISTORY.has(name) && first?.t === "prop") add(null, first.name);
    if (name === "history" && first?.t === "str" && second?.t === "str")
      add(first.value, propertyName(second.value)!);
  });
  return [...found.values()];
}

/** One change of a property (shared/property-history.ts); `value` is null where it was cleared. */
export type HistoryEntry = Pick<PropertyChange, "value" | "delta" | "date">;

/** The note a `history()` names, why none is, or null where the reader gets nothing. */
export type HistoryTarget = { id: string } | { error: string } | null;

/** What the server fetched for a formula's history requests. */
export type HistoryData = {
  /** Every change, oldest first, by `historyKey`. */
  changes: ReadonlyMap<string, readonly HistoryEntry[]>;
  /** By the name each `history()` writes. */
  targets: ReadonlyMap<string, HistoryTarget>;
};

export const historyKey = (noteId: string | number, property: string) =>
  JSON.stringify([noteId, property]);

/** What `GET /api/totals` answers: the totals of every match, and of each group of them. */
export type TotalsAnswer = {
  /** How the groups were made, when asked for: what a `null` key lacks. */
  by?: TotalGroup["by"];
  totals: { name: string; value: FormulaResult }[];
  groups: { key: string | null; totals: { name: string; value: FormulaResult }[] }[];
};

// ---------------------------------------------------------------- grouping

/** How notes are split into groups to total: a prefix's values, or a date property's months. */
export type TotalGroup = { by: "prefix"; prefix: string } | { by: "month"; property: string };

/** `category:` as a grouping by prefix, `month:date` as one by month; null for neither. */
export function parseGroup(text: string): TotalGroup | null {
  const month = /^month:(.+)$/.exec(text);
  if (month) return { by: "month", property: month[1]!.toLowerCase() };
  return /^[^:]+:$/.test(text) ? { by: "prefix", prefix: text.toLowerCase() } : null;
}

/** The keys of the groups a note is in (none: `null`), a month as `YYYY-MM`. */
export function groupKeys(row: Row, group: TotalGroup): (string | null)[] {
  if (group.by === "month") {
    const text = rawValue(row.tags, group.property);
    return [text !== null && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text.slice(0, 7) : null];
  }
  const keys = row.tags.flatMap((tag) =>
    tag.toLowerCase().startsWith(group.prefix) && tag.length > group.prefix.length
      ? [tag.slice(group.prefix.length)]
      : [],
  );
  return keys.length ? [...new Set(keys)] : [null];
}

/** The groups of `rows`: months newest first, values A to Z, and the notes with none last. */
export function groupRows<R extends Row>(rows: readonly R[], group: TotalGroup) {
  const byKey = new Map<string | null, R[]>();
  for (const row of rows)
    for (const key of groupKeys(row, group)) {
      const members = byKey.get(key);
      if (members) members.push(row);
      else byKey.set(key, [row]);
    }
  return [...byKey]
    .map(([key, members]) => ({ key, rows: members }))
    .toSorted((a, b) =>
      a.key === null || b.key === null
        ? Number(a.key === null) - Number(b.key === null)
        : group.by === "month"
          ? order(b.key, a.key)
          : order(a.key, b.key),
    );
}

// ---------------------------------------------------------------- evaluating

/** What a formula is evaluated over. */
export type Context = {
  /** The notes of the group (or every match, for the overall total). */
  rows: readonly Row[];
  /** Every note of the primary search, whichever group: what `whole()` reads. */
  all?: readonly Row[];
  /** Each search a `total(query, …)` names, read ahead (see searchesOf). */
  searches?: ReadonlyMap<string, readonly Row[]>;
  /** The group these rows are, so `total(…, match:)` can follow it. */
  group?: { by: TotalGroup; key: string | null };
  /** How a total's request groups its notes, for the overall figure as for each group. */
  grouping?: TotalGroup;
  /** The notes `running_sum()` adds for each note, first to last; absent without a sort. */
  ordered?: readonly Row[];
  /** Each running sum worked out, by note id. Made on demand. */
  runningCache?: Map<Expr, Map<unknown, V> | FormulaError>;
  /** The view's inputs, by name: values a formula reads like a property outside any note. */
  inputs?: Readonly<Record<string, InputValue>>;
  /** The view's per-note formulas (see compileNoteFormulas), by name, each read like a property. */
  formulas?: ReadonlyMap<string, Expr>;
  /** The past values history functions read (see historyRequestsOf). */
  history?: HistoryData;
  /** The day `today()` is, as YYYY-MM-DD, in the zone the caller reads the view in. */
  today?: string;
  /** What per-note formulas have come to, so a note's value is worked out once. Made on demand. */
  cache?: WeakMap<Row, Map<string, V>>;
};

const typeName = (v: V) =>
  v === null
    ? "nothing"
    : v.k === "num"
      ? "a number"
      : v.k === "money"
        ? "money"
        : v.k === "date"
          ? "a date"
          : v.k === "text"
            ? "text"
            : "a condition";

function readProperty(row: Row, name: string): V {
  const text = rawValue(row.tags, name);
  if (text === null) return null;
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return { k: "num", n: Number(text) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)))
    return { k: "date", d: text };
  const [, currency, amount] = /^([a-z]{3})(-?\d+(?:\.\d+)?)$/.exec(text) ?? [];
  if (currency && amount && CURRENCIES.has(currency))
    return money([[currency, minorOf(amount, currency)]]);
  return { k: "text", s: text };
}

const dayNumber = (d: string) => Math.round(Date.parse(d) / 86_400_000);
const dayName = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);

function combine(a: Money, b: Money, sign: 1n | -1n, span: Span): Money {
  const same = a.size === b.size && [...a.keys()].every((c) => b.has(c));
  if (!same && a.size && b.size)
    throw new FormulaError(
      `Can't add ${[...a.keys()].join("/")} to ${[...b.keys()].join("/")}: currencies never convert`,
      span,
    );
  const out = new Map(a);
  for (const [currency, minor] of b) out.set(currency, (out.get(currency) ?? 0n) + sign * minor);
  return out;
}

function arithmetic(op: BinOp, a: V, b: V, span: Span): V {
  if (a === null || b === null) return null;
  // A literal zero is the identity of money's + and -, so `total(…) + sum(amount)` still reads for
  // a group with nothing in the other search (its empty sum is the number 0).
  if ((op === "+" || op === "-") && a.k === "num" && a.n === 0 && b.k === "money")
    return op === "+" ? b : money([...b.m].map(([c, m]) => [c, -m]));
  if ((op === "+" || op === "-") && b.k === "num" && b.n === 0 && a.k === "money") return a;
  const bad = () =>
    new FormulaError(`Can't use ${op} with ${typeName(a)} and ${typeName(b)}`, span);
  if (a.k === "num" && b.k === "num") {
    if (op === "+") return { k: "num", n: a.n + b.n };
    if (op === "-") return { k: "num", n: a.n - b.n };
    if (op === "*") return { k: "num", n: a.n * b.n };
    return b.n === 0 ? null : { k: "num", n: a.n / b.n };
  }
  if (a.k === "money" && b.k === "money") {
    if (op === "+" || op === "-")
      return { k: "money", m: combine(a.m, b.m, op === "+" ? 1n : -1n, span) };
    if (op === "/") {
      const [[ca, ma] = [], ...extraA] = a.m;
      const [[cb, mb] = [], ...extraB] = b.m;
      if (!ca || !cb || extraA.length || extraB.length || ca !== cb)
        throw new FormulaError(
          "Dividing money needs one and the same currency on both sides",
          span,
        );
      return mb === 0n ? null : { k: "num", n: Number(ma) / Number(mb) };
    }
    throw bad();
  }
  if (a.k === "money" && b.k === "num" && (op === "*" || op === "/")) {
    if (op === "/" && b.n === 0) return null;
    return money(
      [...a.m].map(([c, m]) => [c, op === "*" ? scaled(m, b.n, span) : divided(m, b.n, span)]),
    );
  }
  if (a.k === "num" && b.k === "money" && op === "*")
    return money([...b.m].map(([c, m]) => [c, scaled(m, a.n, span)]));
  if (a.k === "date" && b.k === "num" && (op === "+" || op === "-"))
    return { k: "date", d: dayName(dayNumber(a.d) + (op === "+" ? b.n : -b.n)) };
  if (a.k === "num" && b.k === "date" && op === "+")
    return { k: "date", d: dayName(dayNumber(b.d) + a.n) };
  if (a.k === "date" && b.k === "date" && op === "-")
    return { k: "num", n: dayNumber(a.d) - dayNumber(b.d) };
  throw bad();
}

/** A money figure as a number of whole currency units, to compare it with a plain number. */
const unitsOf = (m: Money) => {
  const [[c, minor] = []] = m;
  return c ? Number(minor) / 10 ** exponentOf(c) : 0;
};

function comparison(op: BinOp, a: V, b: V, span: Span): V {
  if (a === null || b === null)
    return { k: "bool", b: op === "==" ? a === b : op === "!=" ? a !== b : false };
  let sign: number;
  if (a.k === "num" && b.k === "num") sign = Math.sign(a.n - b.n);
  else if (a.k === "date" && b.k === "date") sign = a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
  else if (a.k === "text" && b.k === "text") sign = a.s < b.s ? -1 : a.s > b.s ? 1 : 0;
  else if (a.k === "money" && b.k === "money") {
    if ([...a.m.keys()].join() !== [...b.m.keys()].join() || a.m.size !== 1)
      throw new FormulaError("Money is compared only within one currency", span);
    const [x] = a.m.values();
    const [y] = b.m.values();
    sign = x! < y! ? -1 : x! > y! ? 1 : 0;
  } else if (a.k === "money" && b.k === "num") sign = Math.sign(unitsOf(a.m) - b.n);
  else if (a.k === "num" && b.k === "money") sign = Math.sign(a.n - unitsOf(b.m));
  else if (a.k === "bool" && b.k === "bool" && (op === "==" || op === "!="))
    sign = a.b === b.b ? 0 : 1;
  else if (op === "==" || op === "!=") sign = a.k === b.k ? 0 : 1;
  else throw new FormulaError(`Can't compare ${typeName(a)} with ${typeName(b)}`, span);
  const result =
    op === "<"
      ? sign < 0
      : op === "<="
        ? sign <= 0
        : op === ">"
          ? sign > 0
          : op === ">="
            ? sign >= 0
            : op === "=="
              ? sign === 0
              : sign !== 0;
  return { k: "bool", b: result };
}

const truthy = (v: V) => v !== null && (v.k === "bool" ? v.b : true);

function numberArg(v: V, span: Span): number {
  if (v?.k !== "num") throw new FormulaError("This needs a number", span);
  return v.n;
}

function aggregate(name: string, values: V[], span: Span): V {
  const present = values.filter(
    (v): v is NonNullable<V> => v !== null && v.k !== "text" && v.k !== "bool",
  );
  if (name === "count") return { k: "num", n: values.filter(truthy).length };
  if (name === "min" || name === "max") {
    const pick = (a: NonNullable<V>, b: NonNullable<V>) => {
      const lower = truthy(comparison("<", a, b, span));
      return (name === "min") === lower ? a : b;
    };
    return present.length ? present.reduce(pick) : null;
  }
  const kinds = new Set(present.map((v) => v.k));
  if (kinds.size > 1)
    throw new FormulaError(`${name}() can't mix ${[...kinds].join(" and ")}`, span);
  if (kinds.has("date")) throw new FormulaError(`${name}() doesn't add dates`, span);
  if (kinds.has("money")) {
    const total = new Map<string, bigint>();
    const counts = new Map<string, bigint>();
    for (const v of present)
      if (v.k === "money")
        for (const [c, m] of v.m) {
          total.set(c, (total.get(c) ?? 0n) + m);
          counts.set(c, (counts.get(c) ?? 0n) + 1n);
        }
    if (name === "sum") return { k: "money", m: total };
    // Each currency averages over its own notes, not over every note with money.
    return money([...total].map(([c, m]) => [c, roundDiv(m, counts.get(c)!)]));
  }
  const sum = present.reduce((n, v) => n + (v.k === "num" ? v.n : 0), 0);
  if (name === "sum") return { k: "num", n: sum };
  return present.length ? { k: "num", n: sum / present.length } : null;
}

function roundTo(value: V, digits: number, span: Span): V {
  if (value === null) return null;
  const factor = 10 ** digits;
  if (value.k === "num") return { k: "num", n: Math.round(value.n * factor) / factor };
  if (value.k === "money")
    return money(
      [...value.m].map(([c, minor]) => {
        const step = TEN ** BigInt(Math.max(exponentOf(c) - digits, 0));
        return [c, roundDiv(minor, step) * step];
      }),
    );
  throw new FormulaError("round() takes a number or money", span);
}

// ---------------------------------------------------------------- inputs and per-note formulas

/** The kinds of value a view's input holds. */
export const INPUT_TYPES = ["number", "money", "date", "text"] as const;
export type InputType = (typeof INPUT_TYPES)[number];

/** A value the person typed into a view: its kind and its text (`5.40`, `usd 10`, `2026-12-31`). */
export type InputValue = { type: InputType; value: string };

/** An input as a view stores it, one line: `usd_brl | USD → BRL | number | 5.40`. */
export type InputDef = InputValue & { name: string; label: string };

const NAME = /^[a-z_][a-z0-9_]*$/;
const isDateText = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));

/** The money an input's text is: `usd 10.5` or `usd10.5`, null when it isn't. */
function moneyText(text: string): { currency: string; amount: string } | null {
  const [, currency, amount] = /^([a-z]{3})\s*(-?\d+(?:\.\d+)?)$/i.exec(text.trim()) ?? [];
  const code = currency?.toLowerCase();
  return code && amount && CURRENCIES.has(code) ? { currency: code, amount } : null;
}

/** Whether `value` is a good value for an input of `type` (an empty one is allowed: not set yet). */
export function isInputValue(type: InputType, value: string): boolean {
  const text = value.trim();
  if (!text || type === "text") return true;
  if (type === "number") return /^-?\d+(?:\.\d+)?$/.test(text);
  if (type === "date") return isDateText(text);
  return moneyText(text) !== null;
}

/** What an untyped `name=value` (the API's `input=`) is: a number, money, a date or text. */
export function inferInput(value: string): InputValue {
  const text = value.trim();
  const type = (["number", "date", "money"] as const).find((t) => text && isInputValue(t, text));
  return { type: type ?? "text", value: text };
}

function inputValue({ type, value }: InputValue): V {
  const text = value.trim();
  if (!text || !isInputValue(type, text)) return null;
  if (type === "number") return { k: "num", n: Number(text) };
  if (type === "date") return { k: "date", d: text };
  if (type === "text") return { k: "text", s: text };
  const m = moneyText(text)!;
  return money([[m.currency, minorOf(m.amount, m.currency)]]);
}

/** One line of a view's `inputs`; a FormulaError says what is wrong, at a position in the line. */
export function parseInput(line: string): InputDef {
  // The first three `|` split name, label and type; the rest is the value, whatever it holds.
  const parts: string[] = [];
  let rest = line;
  for (let i = 0; i < 3; i += 1) {
    const at = rest.indexOf("|");
    if (at < 0) break;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at + 1);
  }
  const [name = "", label = "", type = ""] = parts;
  const span = { start: 0, end: line.length };
  if (parts.length < 3) throw new FormulaError("An input is `name | label | type | value`", span);
  if (!NAME.test(name.toLowerCase()))
    throw new FormulaError(
      "An input's name is letters, digits and _, not starting with a digit",
      span,
    );
  if (!(INPUT_TYPES as readonly string[]).includes(type))
    throw new FormulaError(`An input's type is ${INPUT_TYPES.join(", ")}`, span);
  const value = rest.trim();
  if (!isInputValue(type as InputType, value))
    throw new FormulaError(
      `"${value}" is not ${type === "money" ? "money (usd 10)" : `a ${type}`}`,
      span,
    );
  return { name: name.toLowerCase(), label: label || name, type: type as InputType, value };
}

/**
 * The `input=name=value` parameters of a view's input lines, a name in `overrides` (`name=value`)
 * taking the value it is given; lines that don't read are left out.
 */
export function inputParams(lines: readonly string[], overrides: readonly string[] = []): string[] {
  const set = new Map<string, string>();
  for (const line of lines)
    try {
      const { name, value } = parseInput(line);
      set.set(name, value.trim());
    } catch {
      // A line that doesn't read gives no input; the formulas that use it say so.
    }
  for (const text of overrides) {
    const at = text.indexOf("=");
    if (at > 0) set.set(text.slice(0, at).trim().toLowerCase(), text.slice(at + 1));
  }
  return [...set].map(([name, value]) => `${name}=${value}`);
}

/** A per-note formula as a view stores it: `Name = formula`, the name one word. */
export type NoteFormula = { name: string; source: string; offset: number; expr: Expr };

const aggregating = new Set<string>([...AGGREGATES, "whole"]);

/** Where a formula that is read note by note can't reach: other notes, but through `total()`. */
function checkNoteFormula(expr: Expr, inTotal = false): void {
  if (expr.t === "bin") [expr.left, expr.right].forEach((e) => checkNoteFormula(e, inTotal));
  else if (expr.t === "neg") checkNoteFormula(expr.arg, inTotal);
  else if (expr.t === "call") {
    if (aggregating.has(expr.name) && !inTotal)
      throw new FormulaError(
        `${expr.name}() reads many notes: a formula for each note can use it only inside total()`,
        expr,
      );
    // Like total(), history() has rows of its own to aggregate.
    const own = expr.name === "total" || expr.name === "history";
    for (const arg of valueArgs(expr)) checkNoteFormula(arg, inTotal || own);
  }
}

const referencesOf = (expr: Expr): { name: string; span: Span }[] => {
  const found: { name: string; span: Span }[] = [];
  const walk = (e: Expr) => {
    if (e.t === "prop") found.push({ name: e.name, span: e });
    else if (e.t === "bin") [e.left, e.right].forEach(walk);
    else if (e.t === "neg") walk(e.arg);
    // A history()'s expression reads its own rows, never the view's formulas.
    else if (e.t === "call" && e.name !== "history") valueArgs(e).forEach(walk);
  };
  walk(expr);
  return found;
};

/**
 * The lines of a view's `formulas` (`Name = formula`, the name one word) as trees, checked
 * together: a name used twice, or as an input, is an error, and so is a formula that reads
 * itself, directly or through others (the error names the loop). A FormulaError points into
 * the line it is in: `line` says which.
 */
export function compileNoteFormulas(
  lines: readonly string[],
  inputNames: readonly string[] = [],
): { formulas: NoteFormula[]; map: ReadonlyMap<string, Expr> } {
  const formulas: (NoteFormula & { line: number })[] = [];
  lines.forEach((text, line) => {
    const total = parseTotal(text);
    if (!NAME.test(total.name.toLowerCase()) || total.offset === 0)
      throw new FormulaError("Name a formula with one word: `days_left = days(today(), due)`", {
        start: 0,
        end: text.length,
      });
    formulas.push({ ...total, name: total.name.toLowerCase(), line });
    checkNoteFormula(total.expr);
  });
  const seen = new Set<string>(inputNames);
  for (const f of formulas) {
    if (seen.has(f.name))
      throw new FormulaError(`"${f.name}" is already the name of an input or a formula`, {
        start: 0,
        end: f.offset,
      });
    seen.add(f.name);
  }
  const byName = new Map(formulas.map((f) => [f.name, f]));
  const state = new Map<string, "open" | "done">();
  const walk = (f: NoteFormula, path: string[]): void => {
    state.set(f.name, "open");
    for (const ref of referencesOf(f.expr)) {
      const target = byName.get(ref.name);
      if (!target) continue;
      if (state.get(target.name) === "open")
        throw new FormulaError(
          `Formulas read each other in a loop: ${[...path.slice(path.indexOf(target.name)), target.name].join(" → ")}`,
          { start: ref.span.start + f.offset, end: ref.span.end + f.offset },
        );
      if (!state.has(target.name)) walk(target, [...path, target.name]);
    }
    state.set(f.name, "done");
  };
  for (const f of formulas) if (!state.has(f.name)) walk(f, [f.name]);
  return {
    formulas: formulas.map(({ line: _line, ...rest }) => rest),
    map: new Map(formulas.map((f) => [f.name, f.expr])),
  };
}

function noteValue(name: string, expr: Expr, ctx: Context, row: Row): V {
  const cache = (ctx.cache ??= new WeakMap());
  let mine = cache.get(row);
  if (!mine) cache.set(row, (mine = new Map()));
  const known = mine.get(name);
  if (known !== undefined) return known;
  const value = evaluate(expr, { ctx, rows: [], row });
  mine.set(name, value);
  return value;
}

/** What a formula for each note comes to for `row`; throws a FormulaError. */
export function evaluateNote(name: string, context: Context, row: Row): FormulaResult {
  const expr = context.formulas?.get(name);
  if (!expr) throw new FormulaError(`There is no formula "${name}"`, { start: 0, end: 0 });
  const ctx = {
    ...context,
    cache: context.cache ?? new WeakMap(),
    runningCache: context.runningCache ?? new Map(),
  };
  return toResult(noteValue(name, expr, ctx, row));
}

type Scope = { ctx: Context; rows: readonly Row[]; row?: Row };

export const NEEDS_SORT = "running_sum needs a sort. Sort this view by a property, such as date.";

/** A sum built a value at a time, each currency on its own, so a start may name just one. */
class Running {
  private number = 0;
  private readonly money = new Map<string, bigint>();
  constructor(private readonly span: Span) {}

  add(value: V) {
    if (value?.k === "date") throw new FormulaError("running_sum() doesn't add dates", this.span);
    if (value?.k === "num") this.number += value.n;
    if (value?.k === "money")
      for (const [c, m] of value.m) this.money.set(c, (this.money.get(c) ?? 0n) + m);
    if (this.money.size && tidy(this.number) !== 0)
      throw new FormulaError("running_sum() can't mix numbers and money", this.span);
  }

  /** The sum so far; after `value`, only the currencies that value is in. */
  after(value?: V): V {
    if (!this.money.size) return { k: "num", n: this.number };
    if (value?.k !== "money") return money(this.money);
    return money([...value.m.keys()].map((c) => [c, this.money.get(c)!]));
  }
}

function runningStart(expr: Expr & { t: "call" }, ctx: Context) {
  const sum = new Running(expr);
  const start = expr.args[1];
  if (start) sum.add(evaluate(start, { ctx, rows: [] }));
  return sum;
}

/** Every note's running sum, worked out in one pass over the ordered notes. */
function runningByNote(expr: Expr & { t: "call" }, ctx: Context): Map<unknown, V> {
  const cache = (ctx.runningCache ??= new Map());
  let known = cache.get(expr);
  if (known instanceof FormulaError) throw known;
  if (known) return known;
  if (!ctx.ordered) throw new FormulaError(NEEDS_SORT, expr);
  known = new Map();
  try {
    const sum = runningStart(expr, ctx);
    for (const row of ctx.ordered) {
      const value = evaluate(expr.args[0]!, { ctx, rows: [], row });
      sum.add(value);
      known.set(row.id, sum.after(value));
    }
  } catch (error) {
    // Kept too: an `iferror()` around it must not read a sum that stopped half way.
    if (error instanceof FormulaError) cache.set(expr, error);
    throw error;
  }
  cache.set(expr, known);
  return known;
}

const monthOf = (row: Row, group: TotalGroup & { by: "month" }) => groupKeys(row, group)[0];

/** A note's place in the order, or for a total everything up to the group's month. */
function runningSum(expr: Expr & { t: "call" }, scope: Scope): V {
  const { ctx, row } = scope;
  if (row) return runningByNote(expr, ctx).get(row.id) ?? null;
  const { grouping, group } = ctx;
  if (grouping?.by === "prefix")
    throw new FormulaError(
      "running_sum needs time order: group by a month (month:<property>), not a prefix",
      expr,
    );
  if (group && group.key === null) return null;
  let rows = scope.rows;
  if (grouping?.by === "month")
    rows = (ctx.all ?? scope.rows).filter((r) => {
      const month = monthOf(r, grouping);
      return month !== null && (!group || month! <= group.key!);
    });
  const sum = runningStart(expr, ctx);
  for (const r of rows) sum.add(evaluate(expr.args[0]!, { ctx, rows: [], row: r }));
  return sum.after();
}

/** Whether `expr` accumulates, itself or through a formula it reads. */
export function usesRunningSum(expr: Expr, formulas?: ReadonlyMap<string, Expr>): boolean {
  if (expr.t === "prop") {
    const formula = formulas?.get(expr.name);
    return formula !== undefined && usesRunningSum(formula, formulas);
  }
  if (expr.t === "bin") return [expr.left, expr.right].some((e) => usesRunningSum(e, formulas));
  if (expr.t === "neg") return usesRunningSum(expr.arg, formulas);
  if (expr.t !== "call") return false;
  if (expr.name === "history") return false;
  return expr.name === "running_sum" || valueArgs(expr).some((e) => usesRunningSum(e, formulas));
}

/** The names among a view's formula lines that accumulate; none when the lines don't read. */
export function runningNames(lines: readonly string[]): ReadonlySet<string> {
  try {
    const { formulas, map } = compileNoteFormulas(lines);
    return new Set(formulas.filter((f) => usesRunningSum(f.expr, map)).map((f) => f.name));
  } catch (error) {
    if (error instanceof FormulaError) return new Set();
    throw error;
  }
}

function evaluate(expr: Expr, scope: Scope): V {
  if (expr.t === "num") return { k: "num", n: expr.value };
  if (expr.t === "str") return { k: "text", s: expr.value };
  if (expr.t === "money") return money([[expr.currency, minorOf(expr.amount, expr.currency)]]);
  if (expr.t === "prop") {
    const formula = scope.ctx.formulas?.get(expr.name);
    if (formula && scope.row)
      try {
        return noteValue(expr.name, formula, scope.ctx, scope.row);
      } catch (error) {
        // The fault is in that formula's line: in this one, point at where it is read.
        if (error instanceof FormulaError)
          throw new FormulaError(`${expr.name}: ${error.message}`, expr);
        throw error;
      }
    const input = scope.ctx.inputs?.[expr.name];
    if (input) return inputValue(input);
    if (!scope.row)
      throw new FormulaError(
        `"${expr.name}" is read note by note: use it inside sum(), avg(), min(), max() or count()`,
        expr,
      );
    return readProperty(scope.row, expr.name);
  }
  if (expr.t === "neg") {
    const v = evaluate(expr.arg, scope);
    if (v === null) return null;
    if (v.k === "num") return { k: "num", n: -v.n };
    if (v.k === "money") return money([...v.m].map(([c, m]) => [c, -m]));
    throw new FormulaError(`Can't negate ${typeName(v)}`, expr);
  }
  if (expr.t === "bin") {
    const a = evaluate(expr.left, scope);
    const b = evaluate(expr.right, scope);
    return ["+", "-", "*", "/"].includes(expr.op)
      ? arithmetic(expr.op, a, b, expr)
      : comparison(expr.op, a, b, expr);
  }
  return call(expr, scope);
}

/** The changes of the note a formula is being worked out for. */
function ownHistory(expr: Expr & { t: "call" }, scope: Scope) {
  const { name } = expr.args[0] as Expr & { t: "prop" };
  const { row, ctx } = scope;
  if (!row)
    throw new FormulaError(
      `${expr.name}() is read note by note: use it inside sum(), avg(), min(), max() or count()`,
      expr,
    );
  const changes = ctx.history?.changes.get(historyKey(row.id ?? "", name)) ?? [];
  return { changes, values: changes.flatMap((c) => (c.value === null ? [] : [c.value])) };
}

const valueOf = (text: string | null | undefined): V =>
  text === null || text === undefined ? null : readProperty({ tags: [`value:${text}`] }, "value");

/** The day `history_at()` asks for: a date, one written as text, or days from today (`-365d`). */
function dayAsked(value: V, ctx: Context, span: Span): string | null {
  if (value === null) return null;
  if (value.k === "date") return value.d;
  if (value.k === "text") {
    if (isDateText(value.s)) return value.s;
    const offset = relativeDays(value.s);
    if (offset !== null) {
      if (!ctx.today) throw new FormulaError("history_at() needs to know the day", span);
      return addDays(ctx.today, offset);
    }
  }
  throw new FormulaError(
    'history_at() takes a date, "2026-12-31" or days from today "-365d"',
    span,
  );
}

/** `history("note", "prop", expr)`: `expr` over the note's entries, each a row of its own. */
function historyOf(expr: Expr & { t: "call" }, scope: Scope): V {
  const [from, property, body] = expr.args as [Expr & { t: "str" }, Expr & { t: "str" }, Expr];
  const { ctx } = scope;
  const target = ctx.history?.targets.get(from.value);
  if (!target) return null;
  if ("error" in target) throw new FormulaError(target.error, from);
  const entries =
    ctx.history!.changes.get(historyKey(target.id, propertyName(property.value)!)) ?? [];
  const rows = entries.flatMap((entry, i): Row[] =>
    entry.value === null
      ? []
      : [
          {
            id: i,
            tags: HISTORY_FIELDS.flatMap((f) => (entry[f] === null ? [] : [`${f}:${entry[f]}`])),
          },
        ],
  );
  // Neither a formula nor an input of the same name stands in for a row's field.
  const inputs = Object.fromEntries(
    Object.entries(ctx.inputs ?? {}).filter(
      ([name]) => !(HISTORY_FIELDS as readonly string[]).includes(name),
    ),
  );
  // A context of its own: nothing of the outer notes reaches the rows.
  const inner = { rows, all: rows, inputs, ...(ctx.today && { today: ctx.today }) };
  return evaluate(body, { ctx: inner, rows });
}

function call(expr: Expr & { t: "call" }, scope: Scope): V {
  const [first, second, third] = expr.args;
  const here = () => evaluate(first!, scope);
  switch (expr.name) {
    case "sum":
    case "avg":
    case "min":
    case "max":
    case "count": {
      const values = scope.rows.map((row) =>
        first ? evaluate(first, { ...scope, row }) : ({ k: "bool", b: true } as const),
      );
      return aggregate(expr.name, values, expr);
    }
    case "abs": {
      const v = here();
      if (v === null) return null;
      if (v.k === "num") return { k: "num", n: Math.abs(v.n) };
      if (v.k === "money") return money([...v.m].map(([c, m]) => [c, m < 0n ? -m : m]));
      throw new FormulaError("abs() takes a number or money", expr);
    }
    case "round":
      return roundTo(here(), numberArg(evaluate(second!, scope), second!), expr);
    case "percent": {
      const part = here();
      const whole = evaluate(second!, scope);
      // Nothing counted yet (the empty sum is the number 0) is no part of any money: a goal's
      // percentage before its first deposit reads 0, not an error. Plain `/` stays strict.
      if (part?.k === "num" && part.n === 0 && whole?.k === "money") return { k: "num", n: 0 };
      const ratio = arithmetic("/", part, whole, expr);
      // Money by a plain number is money, not a share: say so rather than answer nothing useful.
      if (ratio?.k === "money")
        throw new FormulaError(
          "percent() takes two numbers or two amounts of one currency: write the second with its currency (brl 5000)",
          expr,
        );
      return ratio?.k === "num" ? { k: "num", n: ratio.n * 100 } : ratio;
    }
    case "if":
      return truthy(here()) ? evaluate(second!, scope) : third ? evaluate(third, scope) : null;
    case "currency": {
      const v = here();
      if (v === null) return null;
      if (v.k !== "money") throw new FormulaError("currency() takes money", expr);
      const [only] = v.m.keys();
      return v.m.size === 1 && only ? { k: "text", s: only } : null;
    }
    case "number": {
      const v = here();
      if (v === null) return null;
      if (v.k === "num") return v;
      if (v.k === "money") {
        const [[c, minor] = []] = v.m;
        if (v.m.size !== 1 || !c)
          throw new FormulaError("number() takes money of one currency", expr);
        return { k: "num", n: Number(decimalOf(minor!, c)) };
      }
      throw new FormulaError("number() takes a number or money", expr);
    }
    case "money": {
      const code = here();
      const amount = evaluate(second!, scope);
      if (code === null || amount === null) return null;
      if (code.k !== "text" || !CURRENCIES.has(code.s.toLowerCase()))
        throw new FormulaError("money() starts with a currency code, as text", first!);
      const currency = code.s.toLowerCase();
      if (amount.k !== "num")
        throw new FormulaError("money() takes a number for the amount", second!);
      return money([[currency, scaled(10n ** BigInt(exponentOf(currency)), amount.n, expr)]]);
    }
    case "date": {
      const v = here();
      if (v === null) return null;
      if (v.k === "date") return v;
      if (v.k !== "text" || !isDateText(v.s))
        throw new FormulaError('date() takes a day as text: date("2026-12-31")', expr);
      return { k: "date", d: v.s };
    }
    case "today": {
      const day = scope.ctx.today;
      if (!day) throw new FormulaError("today() needs to know the day", expr);
      return { k: "date", d: day };
    }
    case "days":
    case "months": {
      const a = here();
      const b = evaluate(second!, scope);
      if (a === null || b === null) return null;
      if (a.k !== "date" || b.k !== "date")
        throw new FormulaError(`${expr.name}() takes two dates`, expr);
      if (expr.name === "days") return { k: "num", n: dayNumber(b.d) - dayNumber(a.d) };
      const [from, to, sign] = a.d <= b.d ? [a.d, b.d, 1] : [b.d, a.d, -1];
      const whole =
        (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
        Number(to.slice(5, 7)) -
        Number(from.slice(5, 7)) -
        (Number(to.slice(8, 10)) < Number(from.slice(8, 10)) ? 1 : 0);
      return { k: "num", n: sign * whole };
    }
    case "sqrt": {
      const n = numberArg(here(), first!);
      return n < 0 ? null : { k: "num", n: Math.sqrt(n) };
    }
    case "pow": {
      const n = Math.pow(numberArg(here(), first!), numberArg(evaluate(second!, scope), second!));
      return Number.isFinite(n) ? { k: "num", n } : null;
    }
    case "iferror":
      try {
        return here();
      } catch (error) {
        if (error instanceof FormulaError) return evaluate(second!, scope);
        throw error;
      }
    case "periods": {
      // How many periods of growth at `rate` (0.05 is 5%) take `start` to `target`.
      const rate = numberArg(here(), first!);
      const ratio = arithmetic("/", evaluate(third!, scope), evaluate(second!, scope), expr);
      if (ratio?.k !== "num" || rate <= 0 || ratio.n <= 0) return null;
      return { k: "num", n: Math.ceil(tidy(Math.log(ratio.n) / Math.log(1 + rate))) };
    }
    case "contains":
    case "same": {
      const a = here();
      const b = evaluate(second!, scope);
      if (a === null || b === null) return { k: "bool", b: false };
      if (a.k !== "text" || b.k !== "text")
        throw new FormulaError(`${expr.name}() takes two texts`, expr);
      const [x, y] = [a.s.toLowerCase(), b.s.toLowerCase()];
      return { k: "bool", b: expr.name === "same" ? x === y : x.includes(y) };
    }
    case "next": {
      const date = here();
      const cycle = evaluate(second!, scope);
      if (date === null || cycle === null) return null;
      if (date.k !== "date" || cycle.k !== "text")
        throw new FormulaError("next() takes a date and a cycle as text (`monthly`, `2w`)", expr);
      const parsed = parseCycle(cycle.s);
      if (!parsed)
        throw new FormulaError(`"${cycle.s}" is not a cycle (daily, weekly, 3m…)`, second!);
      const day = scope.ctx.today;
      if (!day) throw new FormulaError("next() needs to know the day", expr);
      const found = nextOnOrAfter(date.d, parsed, day);
      return found ? { k: "date", d: found } : null;
    }
    case "running_sum":
      return runningSum(expr, scope);
    case "history_first":
      return valueOf(ownHistory(expr, scope).values[0]);
    case "history_prev": {
      const { changes, values } = ownHistory(expr, scope);
      const current = changes.at(-1)?.value;
      return valueOf(values.findLast((v) => v !== current));
    }
    case "history_count":
      return { k: "num", n: ownHistory(expr, scope).values.length };
    case "history_distinct":
      return { k: "num", n: new Set(ownHistory(expr, scope).values).size };
    case "history_at": {
      const { changes } = ownHistory(expr, scope);
      const day = dayAsked(evaluate(second!, scope), scope.ctx, second!);
      if (day === null) return null;
      return valueOf(changes.findLast((c) => c.date <= day)?.value);
    }
    case "history":
      return historyOf(expr, scope);
    case "whole":
      return evaluate(first!, { ctx: scope.ctx, rows: scope.ctx.all ?? scope.ctx.rows });
    case "total": {
      const { searches, group } = scope.ctx;
      // Its order is the view's own search's: another search's notes have no place in it.
      if (usesRunningSum(second!, scope.ctx.formulas))
        throw new FormulaError("total() can't read a formula that uses running_sum()", second!);
      let rows = searches?.get((first as Expr & { t: "str" }).value) ?? [];
      if (expr.match !== undefined && scope.row) {
        // Per note (a formula's value): the other search's notes whose property equals this one's.
        const mine = rawValue(scope.row.tags, expr.match);
        const { match } = expr;
        rows = rows.filter((row) => rawValue(row.tags, match) === mine);
      } else if (expr.match !== undefined && group) {
        const { match } = expr;
        rows = rows.filter((row) => {
          const text = rawValue(row.tags, match);
          if (text === null) return group.key === null;
          // A month group holds only real dates; any other text is in the group of none.
          if (group.by.by === "month")
            return (/^\d{4}-\d{2}-\d{2}$/.test(text) ? text.slice(0, 7) : null) === group.key;
          return text === group.key;
        });
      }
      return evaluate(second!, { ctx: { ...scope.ctx, rows, all: rows }, rows });
    }
  }
  throw new FormulaError(`There is no function "${expr.name}"`, expr);
}

/** What a formula comes to over `context`'s notes; throws a FormulaError. */
export const evaluateFormula = (expr: Expr, context: Context): FormulaResult =>
  toResult(evaluate(expr, { ctx: context, rows: context.rows }));
