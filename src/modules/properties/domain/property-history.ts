// How a property changed over a note's revisions, read from their tags alone: the API, a shared
// page and every client show the same rows.
import { authorNames } from "@/modules/access/domain/author";
import { decimalOf, minorOf } from "@/modules/formulas/domain/formula";
import type { PropertyChange } from "@/shared/domain/domain";
import { dayIn } from "@/shared/domain/time-zone";

import { rawValue, readValue } from "./properties";

/** What a revision is read for. */
export type TaggedRevision = {
  id: number;
  tags: readonly string[];
  author: string;
  updated_at: string;
};

/** How many rows an answer holds when it isn't said, and the most it can. */
export const HISTORY_LIMITS = { default: 50, most: 500 } as const;

export const HISTORY_ORDERS = ["desc", "asc"] as const;
export type HistoryOrder = (typeof HISTORY_ORDERS)[number];

/** Whether a delta is said with a `+`: a fall has its sign already, and no change has none. */
export const isRise = (delta: string) => !/^[a-z]*(-|0(\.0*)?$)/.test(delta);

/** `to - from`, two decimal texts, exactly: floats would print `200.04999999999995`. */
function subtract(to: string, from: string): string {
  const places = Math.max(...[to, from].map((n) => n.split(".")[1]?.length ?? 0));
  const scaled = (n: string) => {
    const [whole = "0", fraction = ""] = n.split(".");
    return BigInt(whole + fraction.padEnd(places, "0"));
  };
  const difference = scaled(to) - scaled(from);
  const digits = (difference < 0n ? -difference : difference).toString().padStart(places + 1, "0");
  const whole = digits.slice(0, digits.length - places);
  const fraction = places ? `.${digits.slice(-places)}` : "";
  return `${difference < 0n ? "-" : ""}${whole}${fraction}`;
}

/** The change between two values as a value text, or null when they can't be subtracted. */
function deltaOf(from: string | null, to: string | null): string | null {
  if (from === null || to === null) return null;
  const [a, b] = [readValue(from), readValue(to)];
  if (a.type === "number" && b.type === "number") return subtract(to, from);
  if (a.type !== "money" || b.type !== "money" || a.currency !== b.currency) return null;
  const minor = (text: string) => minorOf(text.slice(3), a.currency);
  return `${a.currency}${decimalOf(minor(to) - minor(from), a.currency)}`;
}

/**
 * Every time property `name` was set, changed or cleared, in the order recorded; `revisions` are
 * oldest first. A revision that leaves the value as it was adds no row. A row is dated by the
 * revision's `dateProperty` when that holds a date, else by the day it was saved in `timeZone`.
 */
export function propertyChanges(
  revisions: readonly TaggedRevision[],
  name: string,
  { dateProperty, timeZone }: { dateProperty?: string | undefined; timeZone: string },
): PropertyChange[] {
  const changes: PropertyChange[] = [];
  let before: string | null = null;
  for (const revision of revisions) {
    const value = rawValue(revision.tags, name);
    if (value === before) continue;
    const given = dateProperty === undefined ? null : rawValue(revision.tags, dateProperty);
    changes.push({
      revision: revision.id,
      value,
      delta: deltaOf(before, value),
      date:
        given !== null && readValue(given).type === "date"
          ? given
          : dayIn(timeZone, Date.parse(revision.updated_at)),
      author: revision.author,
    });
    before = value;
  }
  return changes;
}

/**
 * The rows to show, by date (then the order recorded). Filters apply to whole history's rows, so a
 * row keeps its delta from the value before it even when that one is left out.
 */
export function selectChanges(
  changes: readonly PropertyChange[],
  {
    since,
    until,
    author,
    order,
    limit,
  }: {
    /** `YYYY-MM-DD`, both ends included. */
    since?: string | undefined;
    until?: string | undefined;
    author?: string | undefined;
    order: HistoryOrder;
    limit: number;
  },
): PropertyChange[] {
  // As the other author filters read a name: in any case, with its earlier ones.
  const wanted = author === undefined ? undefined : authorNames(author);
  const rows = changes
    .filter(
      (c) =>
        (since === undefined || c.date >= since) &&
        (until === undefined || c.date <= until) &&
        (wanted === undefined || wanted.includes(c.author.toLowerCase())),
    )
    .toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.revision - b.revision));
  return (order === "desc" ? rows.toReversed() : rows).slice(0, limit);
}
