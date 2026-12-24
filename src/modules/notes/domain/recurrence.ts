/**
 * Recurring dates: a fixed cycle (`weekly`, `3m`) stepped from a date, the one place the math
 * lives so a formula's `next()` and a schedule that creates notes agree on the same day.
 *
 * Months clamp to the month's last day and, given the day the series started on (the anchor), come
 * back to it: Jan 31 + 1 month is Feb 28, and stepping on from there with the anchor gives Mar 31.
 */

import { rawValue } from "@/modules/properties/domain/properties";

/** The properties of a schedule: none of them is copied onto the notes it makes. */
export const SCHEDULE_PROPERTIES = ["every", "next", "until", "tz", "into", "anchor"] as const;

export type Cycle = { every: number; unit: "d" | "w" | "m" | "y" };

const NAMED: Record<string, Cycle> = {
  daily: { every: 1, unit: "d" },
  weekly: { every: 1, unit: "w" },
  monthly: { every: 1, unit: "m" },
  yearly: { every: 1, unit: "y" },
};

/** The cycles that have a name. */
export const NAMED_CYCLES = Object.keys(NAMED);

/** `daily`, `weekly`, `monthly`, `yearly` or `<n>d|w|m|y` as a cycle; null for anything else. */
export function parseCycle(text: string): Cycle | null {
  const t = text.trim().toLowerCase();
  const named = NAMED[t];
  if (named) return named;
  const [, count, unit] = /^(\d{1,4})([dwmy])$/.exec(t) ?? [];
  const every = Number(count);
  return unit && every >= 1 ? { every, unit: unit as Cycle["unit"] } : null;
}

/** The cycle as text that reads back as the same cycle. */
export function printCycle({ every, unit }: Cycle): string {
  if (every === 1) return { d: "daily", w: "weekly", m: "monthly", y: "yearly" }[unit];
  return `${every}${unit}`;
}

const DAY = 86_400_000;
/** Whether `text` is a day that exists, as YYYY-MM-DD: some engines read February 31 as March 3. */
export const isDate = (text: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const at = Date.parse(text);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(text);
};
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

const dayText = (year: number, month: number, day: number) =>
  `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/**
 * The day after `date` (YYYY-MM-DD) in `cycle`, strictly later. `anchorDay` is the day of the
 * month the series started on (default: `date`'s own), so a month that clamped returns to it.
 * Null when `date` isn't a date.
 */
export function nextOccurrence(date: string, cycle: Cycle, anchorDay?: number): string | null {
  if (!isDate(date)) return null;
  const at = Date.parse(date);
  if (cycle.unit === "d" || cycle.unit === "w")
    return new Date(at + cycle.every * (cycle.unit === "w" ? 7 : 1) * DAY)
      .toISOString()
      .slice(0, 10);
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7)) - 1;
  const day = Math.max(anchorDay ?? Number(date.slice(8, 10)), 1);
  const months = cycle.unit === "m" ? cycle.every : cycle.every * 12;
  const total = year * 12 + month + months;
  const y = Math.floor(total / 12);
  const m = total % 12;
  return dayText(y, m, Math.min(day, daysIn(y, m)));
}

/** The first date of the series that is on or after `from`, stepping from `start`; null when none is found within a bound. */
export function nextOnOrAfter(start: string, cycle: Cycle, from: string): string | null {
  if (!isDate(start) || !isDate(from)) return null;
  const anchor = Number(start.slice(8, 10));
  let at: string | null = start;
  for (let i = 0; at && at < from && i < 10_000; i += 1) at = nextOccurrence(at, cycle, anchor);
  return at && at >= from ? at : null;
}

/**
 * The schedule a template once had and has finished: a readable `every:` and `until:` but no
 * `next:` (the server removes `next:` once the following date would pass `until:`). Null for any
 * other note, and for a schedule still running. A client says so instead of showing nothing.
 */
export function endedSchedule(tags: readonly string[]): { cycle: Cycle; until: string } | null {
  if (!tags.includes("kind:template")) return null;
  const cycle = parseCycle(rawValue(tags, "every") ?? "");
  const until = rawValue(tags, "until");
  const next = rawValue(tags, "next");
  if (!cycle || until === null || !isDate(until)) return null;
  return next !== null && isDate(next) ? null : { cycle, until };
}
