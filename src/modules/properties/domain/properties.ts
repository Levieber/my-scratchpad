/**
 * Properties: a prefixed tag read as a name and a typed value (`amount:brl-42.50`), and how
 * search compares and sorts them. A value's type comes from its text alone, so nothing is
 * configured and there is nothing to migrate.
 */

import { type GroupBy, type HighlightRule, inDoneGroup } from "@/modules/views/domain/layouts";

export type Value =
  | { type: "date"; date: string }
  | { type: "number"; number: number }
  | { type: "money"; currency: string; number: number }
  | { type: "text"; text: string };

// ISO 4217's current codes, listed here since each engine's `Intl.supportedValuesOf` differs.
const CURRENCIES = new Set(
  (
    "aed afn all amd ang aoa ars aud awg azn bam bbd bdt bgn bhd bif bmd bnd bob bov brl bsd btn " +
    "bwp byn bzd cad cdf che chf chw clf clp cny cop cou crc cuc cup cve czk djf dkk dop dzd egp " +
    "ern etb eur fjd fkp gbp gel ghs gip gmd gnf gtq gyd hkd hnl htg huf idr ils inr iqd irr isk " +
    "jmd jod jpy kes kgs khr kmf kpw krw kwd kyd kzt lak lbp lkr lrd lsl lyd mad mdl mga mkd mmk " +
    "mnt mop mru mur mvr mwk mxn mxv myr mzn nad ngn nio nok npr nzd omr pab pen pgk php pkr pln " +
    "pyg qar ron rsd rub rwf sar sbd scr sdg sek sgd shp sle sos srd ssp stn svc syp szl thb tjs " +
    "tmt tnd top try ttd twd tzs uah ugx usd usn uyi uyu uyw uzs ved ves vnd vuv wst xaf xag xau " +
    "xba xbb xbc xbd xcd xcg xdr xof xpd xpf xpt xsu xts xua xxx yer zar zmw zwg"
  ).split(" "),
);

const NUMBER = /^-?\d+(?:\.\d+)?$/;
const MONEY = /^([a-z]{3})(.+)$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` of the UTC day `year`-`month`-`day`, days past a month's end running on. */
const dayOf = (year: number, month: number, day: number) => {
  const date = new Date(0);
  // Not Date.UTC, which reads the years 0 to 99 as 1900 to 1999.
  date.setUTCFullYear(year, month - 1, day);
  return date.toISOString().slice(0, 10);
};

/** `day` moved by `days`, on the calendar: no time of day, so no daylight saving. */
export const addDays = (day: string, days: number) =>
  dayOf(Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8)) + days);

/** A property's name as tags hold it (lowercase, without the `:` that ends it), or null. */
export const propertyName = (text: string) => {
  const name = text.trim().toLowerCase();
  return name && !name.includes(":") ? name : null;
};

export function readValue(text: string): Value {
  const date = DATE.exec(text);
  // A day that isn't on the calendar (2026-02-30) runs on into another, so it doesn't read back.
  if (date && dayOf(Number(date[1]), Number(date[2]), Number(date[3])) === text)
    return { type: "date", date: text };
  if (NUMBER.test(text)) return { type: "number", number: Number(text) };
  const [, currency, amount] = MONEY.exec(text) ?? [];
  if (currency && amount && CURRENCIES.has(currency) && NUMBER.test(amount))
    return { type: "money", currency, number: Number(amount) };
  return { type: "text", text };
}

/** The property a tag is, or null for a plain tag. */
export function propertyOf(tag: string): { name: string; value: string } | null {
  const at = tag.indexOf(":");
  return at > 0 && at < tag.length - 1
    ? { name: tag.slice(0, at), value: tag.slice(at + 1) }
    : null;
}

type Op = "<" | "<=" | ">" | ">=" | "=";
export const RANGES = ["this-week", "this-month", "last-month", "this-year"] as const;
type Range = (typeof RANGES)[number];

/**
 * What a search asks of a property: a comparison (of its magnitude when `abs`), or a named range
 * of dates.
 */
export type Condition =
  | { name: string; op: Op; operand: string; abs?: true }
  | { name: string; range: Range };

// A name doesn't end in `-` or `=`, so an arrow (`a->`, `v1=>2`) stays a tag.
const COMPARISON = /^([^:<>]*[^:<>=-])(<=|>=|<|>)(.*)$/;
const RANGE = new RegExp(`^([^:<>]+):(${RANGES.join("|")})$`);
// `fn(property)` compared, `=` allowed: `abs` is the only function, and any other `name(...)`
// stays a tag. The property's name is plain, as in a sort.
const ABS = /^abs\(([^():<>=|*]+)\)(<=|>=|<|>|=)(.*)$/;
/** `today`, or days from it (`7d`, `-7d`); five digits keep the result a date. */
const RELATIVE = /^(?:today|(-?\d{1,5})d)$/;

/** How many days from today `today` or `-30d` is, or null for any other text. */
export function relativeDays(text: string): number | null {
  const found = RELATIVE.exec(text);
  return found ? Number(found[1] ?? 0) : null;
}

/** A search pattern (a `#` token without the `#`) as a condition, or null for a tag or prefix. */
export function parseCondition(pattern: string): Condition | null {
  const range = RANGE.exec(pattern);
  if (range) return { name: range[1]!, range: range[2] as Range };
  const abs = ABS.exec(pattern);
  if (abs) {
    // Magnitude is of numbers, so a date or `today` has nothing to compare it with.
    const type = readValue(abs[3]!).type;
    return type === "number" || type === "money"
      ? { name: abs[1]!, op: abs[2] as Op, operand: abs[3]!, abs: true }
      : null;
  }
  const [, name, op, operand = ""] = COMPARISON.exec(pattern) ?? [];
  // `abs(...)` that ABS didn't take is a malformed call, not a property named so.
  if (!name || /^abs\(.*\)$/.test(name)) return null;
  return RELATIVE.test(operand) || readValue(operand).type !== "text"
    ? { name, op: op as Op, operand }
    : null;
}

/** A comparison whose right side isn't typed yet (`due<`). */
export const isHalfCondition = (pattern: string) =>
  (ABS.exec(pattern) ?? COMPARISON.exec(pattern))?.[3] === "";

/** Whether what a pattern matches changes with the day. */
export function usesToday(pattern: string): boolean {
  const condition = parseCondition(pattern);
  return condition !== null && ("range" in condition || RELATIVE.test(condition.operand));
}

/** The first and last days of a range, the week starting on Monday. */
function rangeOf(range: Range, today: string): [from: string, to: string] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (range === "this-week") {
    const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
    return [monday, addDays(monday, 6)];
  }
  if (range === "this-year") return [dayOf(year, 1, 1), dayOf(year, 12, 31)];
  const first = range === "this-month" ? month : month - 1;
  return [dayOf(year, first, 1), dayOf(year, first + 1, 0)];
}

/**
 * The first and last days a date filter names on the day `today`: a `YYYY-MM-DD` is both, and a
 * range such as `this-year` is its ends. Null for anything else.
 */
export function dayRange(text: string, today: string): [from: string, to: string] | null {
  const range = RANGES.find((r) => r === text);
  if (range) return rangeOf(range, today);
  return readValue(text).type === "date" ? [text, text] : null;
}

const holds = (a: number | string, op: Op, b: number | string) =>
  op === "<" ? a < b : op === "<=" ? a <= b : op === ">" ? a > b : op === ">=" ? a >= b : a === b;

/** Whether a value meets a comparison with `operand`; false for a type it doesn't fit. */
function compares(value: Value, op: Op, operand: Value): boolean {
  if (operand.type === "date") return value.type === "date" && holds(value.date, op, operand.date);
  if (value.type !== "number" && value.type !== "money") return false;
  if (operand.type === "money")
    return (
      value.type === "money" &&
      value.currency === operand.currency &&
      holds(value.number, op, operand.number)
    );
  return operand.type === "number" && holds(value.number, op, operand.number);
}

/** A tag's value of the property `name`, or null when it isn't one. */
export const valueOf = (tag: string, name: string) => {
  const property = propertyOf(tag);
  return property?.name === name ? property.value : null;
};

/** Whether a property's value, as text, meets a condition on the day `today`. */
function testOf(condition: Condition, today: string): (text: string) => boolean {
  if ("range" in condition) {
    const [from, to] = rangeOf(condition.range, today);
    return (text) => {
      const value = readValue(text);
      // A tag spelled like the range itself is what it always was.
      return (
        text === condition.range ||
        (value.type === "date" && value.date >= from && value.date <= to)
      );
    };
  }
  if (condition.abs) {
    const operand = readValue(condition.operand);
    return (text) => {
      const value = readValue(text);
      return (
        (value.type === "number" || value.type === "money") &&
        compares({ ...value, number: Math.abs(value.number) }, condition.op, operand)
      );
    };
  }
  const days = RELATIVE.exec(condition.operand);
  const operand = readValue(days ? addDays(today, Number(days[1] ?? 0)) : condition.operand);
  return (text) => compares(readValue(text), condition.op, operand);
}

/** Which tags meet a condition, on the day `today`. */
export function matcherOf(condition: Condition, today: string): (tag: string) => boolean {
  const test = testOf(condition, today);
  return (tag) => {
    const text = valueOf(tag, condition.name);
    return text !== null && test(text);
  };
}

/** A rule's `when` as a condition, or null when it isn't a property comparison. */
export const parseWhen = (when: string) => parseCondition(when.trim().replace(/^#/, ""));

/** A note's value of the property `name` (its first tag of that name), or null. */
export const rawValue = (tags: readonly string[], name: string) => {
  for (const tag of tags) {
    const value = valueOf(tag, name);
    if (value !== null) return value;
  }
  return null;
};

/** The rules of a view by the property they judge, in order, each ready to test a value. */
export type Highlighter = ReadonlyMap<
  string,
  readonly { rule: HighlightRule; matches: (value: string) => boolean }[]
>;

/** The rules whose `when` is a property comparison or range, ready to test values on `today`. */
export function compileRules(rules: readonly HighlightRule[], today: string): Highlighter {
  const byName = new Map<string, { rule: HighlightRule; matches: (value: string) => boolean }[]>();
  for (const rule of rules) {
    const condition = parseWhen(rule.when);
    if (!condition) continue;
    const entry = { rule, matches: testOf(condition, today) };
    byName.set(condition.name, [...(byName.get(condition.name) ?? []), entry]);
  }
  return byName;
}

/** The first rule the value of property `name` meets, or null. */
export const ruleFor = (highlighter: Highlighter, name: string, value: string) =>
  highlighter.get(name)?.find((c) => c.matches(value))?.rule ?? null;

/**
 * The rule a note's `raw` value of `name` meets: none for a note in the "done" group of its
 * view's grouping, which no longer has a deadline to meet.
 */
export const highlightOf = (
  note: { tags: readonly string[]; progress: { done: number; total: number } },
  name: string,
  raw: string,
  highlighter: Highlighter,
  groupBy?: GroupBy,
) => (inDoneGroup(note, groupBy) ? null : ruleFor(highlighter, name, raw));

/** A sort by a property's value, or by its magnitude (`abs`) when it holds numbers or money. */
export type PropertySort = { by: string; desc: boolean; abs?: true };

/** `due`, `-due`, `abs(amount)` or `-abs(amount)` as a sort, or null when it names no property. */
export function readSort(text: string): PropertySort | null {
  const desc = text.startsWith("-");
  const word = (desc ? text.slice(1) : text).trim().toLowerCase();
  const abs = /^abs\((.*)\)$/.exec(word);
  const by = (abs ? abs[1]! : word).trim();
  return by && !/^-|[:()]/.test(by) ? { by, desc, ...(abs && { abs: true as const }) } : null;
}

const RANK = { date: 0, number: 1, money: 2, text: 3 } as const;
const order = (a: number | string, b: number | string) => (a < b ? -1 : a > b ? 1 : 0);
const sortable = (v: Value) => (v.type === "date" ? v.date : v.type === "text" ? v.text : v.number);

/** Dates, numbers, money by currency, then text; `turn` -1 reverses values within each. */
const compareValues = (a: Value, b: Value, turn: 1 | -1) =>
  RANK[a.type] - RANK[b.type] ||
  (a.type === "money" && b.type === "money" ? order(a.currency, b.currency) : 0) ||
  order(sortable(a), sortable(b)) * turn;

/** What a sort by a property orders these tags by, its earliest value; undefined without one. */
export const sortKeyOf = (tags: readonly string[], { by, abs }: PropertySort): Value | undefined =>
  tags
    .flatMap((tag) => {
      const text = valueOf(tag, by);
      if (text === null) return [];
      const value = readValue(text);
      if (!abs) return [value];
      // Magnitude has no meaning for a date or text: such a note is as good as without one.
      return value.type === "number" || value.type === "money"
        ? [{ ...value, number: Math.abs(value.number) }]
        : [];
    })
    .toSorted((a, b) => compareValues(a, b, 1))[0];

/**
 * `notes` sorted by a property: each by its earliest value, those without it last in both
 * directions, and equal ones kept in the order given.
 */
export function sortNotes<N extends { tags: readonly string[] }>(
  notes: readonly N[],
  sort: PropertySort,
): N[] {
  const keyed = notes.map((note) => ({ note, key: sortKeyOf(note.tags, sort) }));
  return keyed
    .toSorted((a, b) =>
      a.key && b.key
        ? compareValues(a.key, b.key, sort.desc ? -1 : 1)
        : Number(!a.key) - Number(!b.key),
    )
    .map(({ note }) => note);
}

// Kept by zone: a property's history asks for a day once for each of its changes, and making a
// formatter costs far more than using one. Only a zone that exists gets one.
const formatters = new Map<string, Intl.DateTimeFormat>();
const formatIn = (timeZone: string) => {
  let known = formatters.get(timeZone);
  if (!known)
    formatters.set(
      timeZone,
      (known = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })),
    );
  return known;
};

export function isTimeZone(timeZone: string): boolean {
  try {
    formatIn(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** The day it is at `now` in the time zone `timeZone` (an IANA name isTimeZone accepts). */
export function dayIn(timeZone: string, now: number): string {
  const parts = Object.fromEntries(
    formatIn(timeZone)
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return `${parts["year"]}-${parts["month"]}-${parts["day"]}`;
}

/** This device's time zone, for the clients to send; undefined when it has none to name. */
export function deviceTimeZone(): string | undefined {
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isTimeZone(zone) ? zone : undefined;
}

/** What a property's values read as, from the rest of the notes: its name, its types, how many notes use it and its most used values. */
export type PropertyUse = {
  name: string;
  types: Value["type"][];
  notes: number;
  values: { value: string; count: number }[];
};

const VALUES_SHOWN = 10;

/** The properties the notes' tags name, most used first; each note counts once for each name. */
export function propertiesIn(notes: readonly { tags: readonly string[] }[]): PropertyUse[] {
  const byName = new Map<
    string,
    { notes: number; types: Set<Value["type"]>; values: Map<string, number> }
  >();
  for (const { tags } of notes) {
    const named = new Set<string>();
    for (const tag of new Set(tags)) {
      const property = propertyOf(tag);
      if (!property) continue;
      const entry = byName.get(property.name) ?? {
        notes: 0,
        types: new Set<Value["type"]>(),
        values: new Map<string, number>(),
      };
      byName.set(property.name, entry);
      entry.types.add(readValue(property.value).type);
      entry.values.set(property.value, (entry.values.get(property.value) ?? 0) + 1);
      if (!named.has(property.name)) {
        named.add(property.name);
        entry.notes++;
      }
    }
  }
  return [...byName]
    .map(([name, { notes: count, types, values }]) => ({
      name,
      types: [...types].toSorted((a, b) => RANK[a] - RANK[b]),
      notes: count,
      values: [...values]
        .map(([value, n]) => ({ value, count: n }))
        .toSorted((a, b) => b.count - a.count || order(a.value, b.value))
        .slice(0, VALUES_SHOWN),
    }))
    .toSorted((a, b) => b.notes - a.notes || order(a.name, b.name));
}

/** The currency codes a money value may name (ISO 4217, lowercase). */
export const currencyCodes: readonly string[] = [...CURRENCIES];

/** A property's name as a heading: capitalized, as the built-in columns are. */
export const propertyHeading = (name: string, locale?: string) =>
  name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
