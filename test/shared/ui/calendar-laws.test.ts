// Calendar date arithmetic and month-grid layout laws: pure UTC date math, locale/week-start
// rotation, keyboard navigation steps, and month/year clamping hold for any calendar date.
import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import {
  addDays,
  addMonths,
  addYears,
  endOfWeek,
  formatLongDate,
  formatMonthYear,
  monthGrid,
  monthNames,
  startOfWeek,
  type WeekStart,
  weekdayNames,
  yearRange,
} from "@/shared/ui/helpers/calendar";

const weekStartArb = fc.constantFrom<WeekStart>(0, 1, 2, 3, 4, 5, 6);
const yearArb = fc.integer({ min: 1970, max: 2100 });
const monthArb = fc.integer({ min: 1, max: 12 });

const isoDateArb = fc.tuple(yearArb, monthArb, fc.integer({ min: 1, max: 31 })).map(([y, m, d]) => {
  const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const day = Math.min(d, maxDay);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
});

const utcDayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

law("calendar: monthGrid covers every day of the month once in complete 7-column weeks", {
  statement:
    "For any year, month, and weekStart (0..6), monthGrid produces rows of 7 cells whose non-null ISO dates are the exact sequence 1..daysInMonth, aligned to the requested first day of the week.",
  authority: "src/shared/ui/helpers/calendar.ts",
  limits: "Gregorian calendar years 1970..2100 in UTC.",
  inputs: fc.record({
    year: yearArb,
    month: monthArb,
    weekStart: weekStartArb,
  }),
  states: ["leap-february", "starts-on-week-start", "six-week-month"],
  constructed: [
    {
      name: "leap February on Monday-start calendar",
      enters: ["leap-february"],
      input: { year: 2024, month: 2, weekStart: 1 },
    },
    {
      name: "month starting on weekStart (Feb 2026 starts Sunday)",
      enters: ["starts-on-week-start"],
      input: { year: 2026, month: 2, weekStart: 0 },
    },
    {
      name: "six-week month (Aug 2026 on Sunday-start calendar)",
      enters: ["six-week-month"],
      input: { year: 2026, month: 8, weekStart: 0 },
    },
  ],
  check: ({ year, month, weekStart }, reach) => {
    const weeks = monthGrid(year, month, weekStart);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (month === 2 && daysInMonth === 29) reach("leap-february");
    if (weeks.length === 6) reach("six-week-month");
    if (weeks[0]?.[0] !== null) reach("starts-on-week-start");

    expect(weeks.length).toBeGreaterThanOrEqual(4);
    expect(weeks.length).toBeLessThanOrEqual(6);
    for (const week of weeks) expect(week).toHaveLength(7);

    const days = weeks.flat().filter((cell): cell is string => cell !== null);
    expect(days).toHaveLength(daysInMonth);
    for (let i = 0; i < daysInMonth; i++) {
      const expected = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
      expect(days[i]).toBe(expected);
    }

    // Every non-null cell sits in the column matching its UTC weekday relative to weekStart.
    for (const week of weeks) {
      for (let col = 0; col < 7; col++) {
        const cell = week[col];
        if (cell !== null && cell !== undefined) {
          expect((utcDayOf(cell) - weekStart + 7) % 7).toBe(col);
        }
      }
    }
  },
});

law("calendar: day, week, month, and year navigation preserve calendar invariants", {
  statement:
    "addDays is invertible, startOfWeek/endOfWeek bracket any date within a 6-day span aligned to weekStart, and addMonths/addYears clamp to the target month's last valid day.",
  authority: "src/shared/ui/helpers/calendar.ts",
  limits: "Gregorian calendar years 1970..2100 in UTC.",
  inputs: fc.record({
    iso: isoDateArb,
    deltaDays: fc.integer({ min: -400, max: 400 }),
    deltaMonths: fc.integer({ min: -24, max: 24 }),
    weekStart: weekStartArb,
  }),
  states: ["month-clamped", "leap-day-clamped"],
  constructed: [
    {
      name: "Jan 31 + 1 month clamps to Feb 28",
      enters: ["month-clamped"],
      input: { iso: "2026-01-31", deltaDays: 1, deltaMonths: 1, weekStart: 0 },
    },
    {
      name: "Feb 29 leap day + 1 year clamps to Feb 28",
      enters: ["month-clamped", "leap-day-clamped"],
      input: { iso: "2024-02-29", deltaDays: -1, deltaMonths: 12, weekStart: 1 },
    },
  ],
  check: ({ iso, deltaDays, deltaMonths, weekStart }, reach) => {
    // Round-trip day stepping.
    expect(addDays(addDays(iso, deltaDays), -deltaDays)).toBe(iso);

    // Week boundaries respect weekStart and span 6 days.
    const start = startOfWeek(iso, weekStart);
    const end = endOfWeek(iso, weekStart);
    expect(utcDayOf(start)).toBe(weekStart);
    expect(addDays(start, 6)).toBe(end);
    expect(start <= iso && iso <= end).toBe(true);

    // Month stepping clamps day-of-month to target month length.
    const nextMonth = addMonths(iso, deltaMonths);
    const origDay = Number(iso.slice(8, 10));
    const nextDay = Number(nextMonth.slice(8, 10));
    if (nextDay < origDay) reach("month-clamped");
    expect(nextDay).toBeLessThanOrEqual(origDay);

    // Year stepping clamps Feb 29 on a leap year to Feb 28 on a non-leap year.
    const nextYear = addYears(iso, 1);
    if (iso.endsWith("-02-29") && nextYear.endsWith("-02-28")) reach("leap-day-clamped");
    expect(Number(nextYear.slice(0, 4))).toBe(Number(iso.slice(0, 4)) + 1);
  },
});

describe("calendar localization and year range", () => {
  test("weekdayNames rotates 7 localized weekday labels to start on weekStart", () => {
    const sunFirst = weekdayNames("en-US", 0);
    const monFirst = weekdayNames("en-US", 1);
    expect(sunFirst).toHaveLength(7);
    expect(monFirst).toHaveLength(7);
    expect(sunFirst[0]?.long).toBe("Sunday");
    expect(monFirst[0]?.long).toBe("Monday");
    expect(monFirst[6]?.long).toBe("Sunday");
  });

  test("monthNames returns 12 localized months and formatters respect locale", () => {
    const months = monthNames("en-US");
    expect(months).toHaveLength(12);
    expect(months[0]?.short).toBe("Jan");
    expect(months[11]?.long).toBe("December");
    expect(formatMonthYear(2026, 12, "en-US")).toBe("December 2026");
    expect(formatLongDate("2026-12-20", "en-US")).toBe("December 20, 2026");
  });

  test("yearRange returns a 12-year block containing the active year", () => {
    const range = yearRange(2026);
    expect(range).toHaveLength(12);
    expect(range).toContain(2026);
    expect(range[11]! - range[0]!).toBe(11);
  });
});
