/**
 * Formulas: the small expression language behind a view's totals (`Spent = abs(sum(amount))`),
 * written once for the server, the PWA, `pad` and MCP. It is a safe language, not scripts: no
 * names but properties and the functions below, nothing that reaches the network, the DOM or
 * the clock, so it may run on a shared page. docs/formulas.md says what it reads.
 *
 * Money is counted in whole minor units of its currency (BigInt, the exponent of ISO 4217), so a
 * sum never drifts the way floats do, and currencies never convert: adding two is an error.
 *
 * Additive only, like the markdown dialect: a new function or operator gets the next
 * FORMULAS_VERSION; the meaning of what exists never changes.
 */

import { currencyCodes, rawValue } from "./properties";

export const FORMULAS_VERSION = 1;

/** A note as a formula reads it: its tags are its properties. */
export type Row = { readonly tags: readonly string[] };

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
} as const satisfies Record<string, readonly [number, number]>;

type FunctionName = keyof typeof FUNCTIONS;
const AGGREGATES = new Set<string>(["sum", "avg", "min", "max", "count"]);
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
    return { t: "call", name: name.text, args, ...(match !== undefined && { match }), ...span };
  }
}

/** Where aggregates can't go: inside another's argument, or inside a cross-search total. */
function validate(expr: Expr, inRow: boolean, inTotal: boolean): void {
  if (expr.t === "bin") {
    validate(expr.left, inRow, inTotal);
    validate(expr.right, inRow, inTotal);
  } else if (expr.t === "neg") validate(expr.arg, inRow, inTotal);
  else if (expr.t === "call") {
    if (AGGREGATES.has(expr.name) && inRow)
      throw new FormulaError(`${expr.name}() can't be inside another aggregate`, expr);
    if ((expr.name === "total" || expr.name === "whole") && inRow)
      throw new FormulaError(`${expr.name}() can't be inside an aggregate`, expr);
    if (expr.name === "total" && inTotal)
      throw new FormulaError("total() can't be inside another total()", expr);
    const row = inRow || AGGREGATES.has(expr.name);
    expr.args.forEach((arg, i) => {
      if (expr.name === "total" && i === 0) return;
      validate(arg, row, inTotal || expr.name === "total");
    });
  }
}

/** A formula's text as a tree, or a FormulaError saying where it is wrong. */
export function parseFormula(source: string): Expr {
  try {
    const expr = new Reader(tokenize(source)).formula();
    validate(expr, false, false);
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

/** The searches a formula's `total(query, …)` reads, for a server to fetch before evaluating. */
export function searchesOf(expr: Expr): string[] {
  const found = new Set<string>();
  const walk = (e: Expr) => {
    if (e.t === "bin") [e.left, e.right].forEach(walk);
    else if (e.t === "neg") walk(e.arg);
    else if (e.t === "call") {
      if (e.name === "total" && e.args[0]?.t === "str") found.add(e.args[0].value);
      e.args.forEach(walk);
    }
  };
  walk(expr);
  return [...found];
}

/** What `GET /api/totals` answers: the totals of every match, and of each group of them. */
export type TotalsAnswer = {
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

type Scope = { ctx: Context; rows: readonly Row[]; row?: Row };

function evaluate(expr: Expr, scope: Scope): V {
  if (expr.t === "num") return { k: "num", n: expr.value };
  if (expr.t === "str") return { k: "text", s: expr.value };
  if (expr.t === "money") return money([[expr.currency, minorOf(expr.amount, expr.currency)]]);
  if (expr.t === "prop") {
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
      const ratio = arithmetic("/", here(), evaluate(second!, scope), expr);
      return ratio?.k === "num" ? { k: "num", n: ratio.n * 100 } : ratio;
    }
    case "if":
      return truthy(here()) ? evaluate(second!, scope) : third ? evaluate(third, scope) : null;
    case "whole":
      return evaluate(first!, { ctx: scope.ctx, rows: scope.ctx.all ?? scope.ctx.rows });
    case "total": {
      const { searches, group } = scope.ctx;
      let rows = searches?.get((first as Expr & { t: "str" }).value) ?? [];
      if (expr.match !== undefined && group) {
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
