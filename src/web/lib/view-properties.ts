// What a view's `properties` and `deadline` options (shared/domain.ts LAYOUT_OPTIONS) show of a
// note: each property's value as text, and where a deadline stands. Pure, so tested without React.
import { type GroupBy, inDoneGroup } from "@/shared/layouts";
import {
  dayIn,
  deadlineOf,
  deviceTimeZone,
  propertyOf,
  readValue,
  valueOf,
} from "@/shared/properties";
import type { Note } from "@/web/lib/api";
import { locale } from "@/web/lib/lang";

/** The property names a view shows, from what is stored (any version of the app wrote it). */
export const readProperties = (stored: unknown): string[] =>
  Array.isArray(stored)
    ? [...new Set(stored.filter((p): p is string => typeof p === "string" && p !== ""))]
    : [];

/** The properties a view shows: its own, and its deadline's, which has to show to be flagged. */
export const withDeadline = (properties: readonly string[], deadline: string | null) =>
  deadline && !properties.includes(deadline) ? [...properties, deadline] : [...properties];

/** The deadline's property name, or null. */
export const readDeadline = (stored: unknown): string | null =>
  typeof stored === "string" && stored ? stored : null;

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
  properties: readonly string[];
  deadline: string | null;
  groupBy: GroupBy;
  today: string;
};

export type ShownProperty = {
  name: string;
  text: string;
  numeric: boolean;
  /** Only the deadline property, and never on a note already in the "done" group. */
  state: "overdue" | "close" | null;
};

/** `tags` without the properties a view shows, which it says in their own values. */
export const withoutShown = (tags: readonly string[], shown: readonly string[]) =>
  shown.length ? tags.filter((tag) => !shown.includes(propertyOf(tag)?.name ?? "")) : tags;

/** One property of a note as shown, or null when the note has no value for it. */
export function shownProperty(
  note: Pick<Note, "tags" | "progress">,
  name: string,
  context: Pick<PropertyContext, "deadline" | "groupBy" | "today">,
): ShownProperty | null {
  const raw = note.tags.map((tag) => valueOf(tag, name)).find((v) => v !== null);
  if (raw === undefined || raw === null) return null;
  const state =
    name === context.deadline && !inDoneGroup(note, context.groupBy)
      ? // The value shown is the one that is judged, when a note has the property twice.
        deadlineOf([`${name}:${raw}`], name, context.today)
      : null;
  return { name, ...formatValue(raw), state };
}

/** The properties a view shows of a note, in the view's order, leaving out those it lacks. */
export const shownProperties = (note: Pick<Note, "tags" | "progress">, c: PropertyContext) =>
  c.properties.flatMap((name) => shownProperty(note, name, c) ?? []);
