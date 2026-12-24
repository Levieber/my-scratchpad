// Pure UTC calendar math and Intl locale helpers for DateField. Keeping dates in UTC prevents
// local time-zone offsets from shifting a picked day across midnight.

export type WeekStart = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const DAY_MS = 86_400_000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Today's calendar date as `YYYY-MM-DD` in UTC. */
export const todayIso = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

/** Formats integer year/month (1..12)/day (1..31) into `YYYY-MM-DD`. */
export const formatIso = (year: number, month: number, day: number) =>
  `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** Parses `YYYY-MM-DD` into numeric parts, or null if invalid. */
export function parseIso(iso: string): { year: number; month: number; day: number } | null {
  const m = ISO_RE.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12) return null;
  const max = daysInMonth(year, month);
  if (day < 1 || day > max) return null;
  return { year, month, day };
}

/** Number of days in `year`/`month` (1..12). */
export const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const utcTimeOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Adds `days` (positive or negative) to an ISO date in UTC. */
export function addDays(iso: string, days: number): string {
  return todayIso(utcTimeOf(iso) + days * DAY_MS);
}

/** Adds `months` to an ISO date, clamping day-of-month to the target month's length. */
export function addMonths(iso: string, months: number): string {
  const parts = parseIso(iso);
  if (!parts) return iso;
  const first = new Date(Date.UTC(parts.year, parts.month - 1 + months, 1));
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth() + 1;
  return formatIso(year, month, Math.min(parts.day, daysInMonth(year, month)));
}

/** Adds `years` to an ISO date, clamping leap days (Feb 29 -> Feb 28). */
export const addYears = (iso: string, years: number): string => addMonths(iso, years * 12);

/** Moves `iso` to the first day of its week according to `weekStart`. */
export function startOfWeek(iso: string, weekStart: WeekStart = 0): string {
  const dow = new Date(utcTimeOf(iso)).getUTCDay();
  const offset = (dow - weekStart + 7) % 7;
  return addDays(iso, -offset);
}

/** Moves `iso` to the last day of its week according to `weekStart`. */
export const endOfWeek = (iso: string, weekStart: WeekStart = 0): string =>
  addDays(startOfWeek(iso, weekStart), 6);

/**
 * Builds complete 7-column weeks for `year`/`month` (1..12) aligned to `weekStart`.
 * Leading and trailing slots outside the month are `null`.
 */
export function monthGrid(
  year: number,
  month: number,
  weekStart: WeekStart = 0,
): (string | null)[][] {
  const first = Date.UTC(year, month - 1, 1);
  const lead = (new Date(first).getUTCDay() - weekStart + 7) % 7;
  const total = daysInMonth(year, month);
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: total }, (_, i) => formatIso(year, month, i + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** A stable 12-year block containing `year`, for quick year switching. */
export function yearRange(year: number): number[] {
  const start = Math.floor(year / 12) * 12;
  return Array.from({ length: 12 }, (_, i) => start + i);
}

/** Localized narrow and full weekday names rotated to begin on `weekStart` (Jan 4, 2026 = Sun). */
export function weekdayNames(
  locale?: string,
  weekStart: WeekStart = 0,
): { narrow: string; long: string }[] {
  const narrow = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => {
    const d = Date.UTC(2026, 0, 4 + ((weekStart + i) % 7));
    return { narrow: narrow.format(d), long: long.format(d) };
  });
}

/** Localized short and full names for months 1..12. */
export function monthNames(locale?: string): { month: number; short: string; long: string }[] {
  const short = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, i) => {
    const d = Date.UTC(2026, i, 1);
    return { month: i + 1, short: short.format(d), long: long.format(d) };
  });
}

/** Localized month + year heading (e.g. "December 2026"). */
export const formatMonthYear = (year: number, month: number, locale?: string) =>
  new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    Date.UTC(year, month - 1, 1),
  );

/** Localized full date label (e.g. "December 20, 2026"). */
export const formatLongDate = (iso: string, locale?: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(utcTimeOf(iso));
