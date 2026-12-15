// What a view's `properties` and `highlight` options (shared/domain.ts LAYOUT_OPTIONS) show of a
// note: each property's value as text, and the rule it meets. Pure, so tested without React.
import {
  type GroupBy,
  HIGHLIGHT_TONES,
  type HighlightRule,
  inDoneGroup,
  isObject,
} from "@/shared/layouts";
import {
  type CompiledRule,
  compileRules,
  dayIn,
  deviceTimeZone,
  propertyOf,
  readValue,
  ruleFor,
  valueOf,
} from "@/shared/properties";
import type { Note } from "@/web/lib/api";
import { locale } from "@/web/lib/lang";

/** The property names a view shows, from what is stored (any version of the app wrote it). */
export const readProperties = (stored: unknown): string[] =>
  Array.isArray(stored)
    ? [...new Set(stored.filter((p): p is string => typeof p === "string" && p !== ""))]
    : [];

/** The highlight rules a view stores, leaving out what this app can't read (a newer app's). */
export const readHighlight = (stored: unknown): HighlightRule[] =>
  Array.isArray(stored)
    ? stored.flatMap((rule): HighlightRule[] =>
        isObject(rule) &&
        typeof rule["when"] === "string" &&
        typeof rule["label"] === "string" &&
        HIGHLIGHT_TONES.some((tone) => tone === rule["tone"])
          ? [rule as HighlightRule]
          : [],
      )
    : [];

/** A value as a person reads it: dates and numbers by the locale, money in its currency. */
export function formatValue(raw: string): { text: string; numeric: boolean } {
  const value = readValue(raw);
  if (value.type === "date") {
    const date = new Date(`${value.date}T00:00:00Z`);
    return {
      text: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date),
      numeric: false,
    };
  }
  if (value.type === "number")
    return { text: new Intl.NumberFormat(locale).format(value.number), numeric: true };
  if (value.type === "money")
    return {
      text: new Intl.NumberFormat(locale, { style: "currency", currency: value.currency }).format(
        value.number,
      ),
      numeric: true,
    };
  return { text: value.text, numeric: false };
}

/** The day it is in `zone` (this device's own when none is chosen). */
export const todayIn = (zone: string) => dayIn(zone || deviceTimeZone() || "UTC", Date.now());

/** What decides how a view shows its properties: its options, and the day it is. */
export type PropertyContext = {
  /** Those it lists, then those only a rule names: a highlighted value has to show. */
  properties: readonly string[];
  rules: readonly CompiledRule[];
  groupBy: GroupBy;
};

/** The context for a view's stored `properties` and `highlight`, on the day it is in `zone`. */
export function propertyContextOf(from: {
  properties: unknown;
  highlight: unknown;
  groupBy: GroupBy;
  zone: string;
}): PropertyContext {
  const listed = readProperties(from.properties);
  const rules = compileRules(readHighlight(from.highlight), todayIn(from.zone));
  const named = rules.map((c) => c.name).filter((name) => !listed.includes(name));
  return { properties: [...new Set([...listed, ...named])], rules, groupBy: from.groupBy };
}

export type ShownProperty = {
  name: string;
  text: string;
  numeric: boolean;
  /** The rule its value meets, never on a note already in the "done" group. */
  highlight: HighlightRule | null;
};

/** One property of a note as shown, or null when the note has no value for it. */
export function shownProperty(
  note: Pick<Note, "tags" | "progress">,
  name: string,
  context: Pick<PropertyContext, "rules" | "groupBy">,
): ShownProperty | null {
  const raw = note.tags.map((tag) => valueOf(tag, name)).find((v) => v !== null);
  if (raw === undefined || raw === null) return null;
  const highlight = inDoneGroup(note, context.groupBy) ? null : ruleFor(context.rules, name, raw);
  return { name, ...formatValue(raw), highlight };
}

/** `tags` without the properties a view shows, which it says in their own values. */
export const withoutShown = (tags: readonly string[], shown: readonly string[]) =>
  shown.length ? tags.filter((tag) => !shown.includes(propertyOf(tag)?.name ?? "")) : tags;

/** The properties a view shows of a note, in the view's order, leaving out those it lacks. */
export const shownProperties = (note: Pick<Note, "tags" | "progress">, c: PropertyContext) =>
  c.properties.flatMap((name) => shownProperty(note, name, c) ?? []);
