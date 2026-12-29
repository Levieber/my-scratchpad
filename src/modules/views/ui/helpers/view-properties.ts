import type { Note } from "@/app/ui/helpers/api";
import { timeZone } from "@/app/ui/helpers/time-zone";
import { computedOf, formatComputed } from "@/modules/blocks/ui/helpers/computing";
import {
  compileRules,
  type Highlighter,
  highlightOf,
  propertyOf,
  rawValue,
  readValue,
  propertyHeading,
} from "@/modules/properties/domain/properties";
// What a view's `properties` and `highlight` options (shared/domain/domain.ts LAYOUT_OPTIONS) show of a
// note: each property's value as text, and the rule it meets (decided in properties/domain/properties.ts, so
// every client judges alike). Pure, so tested without React.
import {
  type GroupBy,
  type HighlightRule,
  inDoneGroup,
  isFormulaRule,
  readHighlightRules,
  readPropertyNames,
} from "@/modules/views/domain/layouts";
import { today } from "@/shared/domain/time-zone";
import { locale } from "@/shared/ui/helpers/lang";

const dates = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
const brief = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
const numbers = new Intl.NumberFormat(locale);
// One formatter per currency: building one costs far more than formatting with it.
const currencies = new Map<string, Intl.NumberFormat>();
const money = (currency: string) => {
  const known = currencies.get(currency);
  if (known) return known;
  const made = new Intl.NumberFormat(locale, { style: "currency", currency });
  currencies.set(currency, made);
  return made;
};

/** A value as a person reads it: dates and numbers by the locale, money in its currency. */
export function formatValue(raw: string): {
  text: string;
  /** A date without its year, for a card where room is short. */
  brief: string;
  kind: ReturnType<typeof readValue>["type"];
} {
  const value = readValue(raw);
  if (value.type === "date") {
    const day = new Date(`${value.date}T00:00:00Z`);
    return { text: dates.format(day), brief: brief.format(day), kind: "date" };
  }
  const text =
    value.type === "number"
      ? numbers.format(value.number)
      : value.type === "money"
        ? money(value.currency).format(value.number)
        : value.text;
  return { text, brief: text, kind: value.type };
}

/** A property's name as the sort control lists it: capitalized, as the built-in columns are. */
export const propertyLabel = (name: string) => propertyHeading(name, locale);

/** Whether a value lines up with the numbers: a table's column of them is right-aligned. */
export const isNumeric = (raw: string) => {
  const { type } = readValue(raw);
  return type === "number" || type === "money";
};

/** The day it is in `zone` (this device's own when none is chosen). */
export const todayIn = (zone: string) => today(zone || timeZone());

/** What decides how a view shows its properties: its options, and the day it is. */
export type PropertyContext = {
  /** Those it lists, then those only a rule names: a highlighted value has to show. */
  properties: readonly string[];
  /** The same, as a set, to leave their tags out of a tag list. */
  shown: ReadonlySet<string>;
  rules: Highlighter;
  /** The rules written as formulas, by the position the server computes their condition under. */
  formulaRules: readonly { index: number; rule: HighlightRule }[];
  groupBy: GroupBy;
};

/** The context for a view's stored `properties` and `highlight`, on the day it is in `zone`. */
export function propertyContextOf(from: {
  properties: unknown;
  highlight: unknown;
  groupBy: GroupBy;
  zone: string;
}): PropertyContext {
  const all = readHighlightRules(from.highlight);
  const rules = compileRules(all, todayIn(from.zone));
  const formulaRules = all.flatMap((rule, index) =>
    isFormulaRule(rule.when) ? [{ index, rule }] : [],
  );
  const properties = [
    ...new Set([
      ...readPropertyNames(from.properties),
      ...rules.keys(),
      ...formulaRules.flatMap(({ rule }) => rule.on ?? []),
    ]),
  ];
  return { properties, shown: new Set(properties), rules, formulaRules, groupBy: from.groupBy };
}

export type ShownProperty = {
  name: string;
  text: string;
  brief: string;
  kind: ReturnType<typeof formatValue>["kind"];
  /** The rule its value meets, never on a note already in the "done" group. */
  highlight: HighlightRule | null;
};

/** One property of a note as shown, or null when the note has no value for it. */
export function shownProperty(
  note: Pick<Note, "tags" | "progress">,
  name: string,
  context: Pick<PropertyContext, "rules" | "groupBy" | "formulaRules">,
): ShownProperty | null {
  const raw = rawValue(note.tags, name);
  // The first formula rule on this value whose condition the server found true.
  const byFormula = () =>
    inDoneGroup(note, context.groupBy)
      ? null
      : (context.formulaRules.find(
          ({ index, rule }) =>
            rule.on === name &&
            (computedOf(note, `_hl${index}`) as { text?: string })?.text === "true",
        )?.rule ?? null);
  if (raw === null) {
    // A formula of the view: what the server computed for this note, shown like a property.
    const computed = computedOf(note, name);
    const shown = computed && formatComputed(computed, locale);
    return shown
      ? { name, text: shown.text, brief: shown.text, kind: shown.kind, highlight: byFormula() }
      : null;
  }
  return {
    name,
    ...formatValue(raw),
    highlight: highlightOf(note, name, raw, context.rules, context.groupBy) ?? byFormula(),
  };
}

/** `tags` without the properties a view shows, which it says in their own values. */
export const withoutShown = (tags: readonly string[], shown: ReadonlySet<string>) =>
  shown.size ? tags.filter((tag) => !shown.has(propertyOf(tag)?.name ?? "")) : tags;

/** The properties a view shows of a note, in the view's order, leaving out those it lacks. */
export const shownProperties = (note: Pick<Note, "tags" | "progress">, c: PropertyContext) =>
  c.properties.flatMap((name) => shownProperty(note, name, c) ?? []);
