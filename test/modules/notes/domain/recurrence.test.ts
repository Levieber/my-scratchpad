import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import {
  endedSchedule,
  nextOccurrence,
  nextOnOrAfter,
  parseCycle,
  printCycle,
} from "@/modules/notes/domain/recurrence";

describe("cycles", () => {
  test("names and counts parse, and print back", () => {
    expect(parseCycle("weekly")).toEqual({ every: 1, unit: "w" });
    expect(parseCycle("3M")).toEqual({ every: 3, unit: "m" });
    expect(parseCycle("0d")).toBeNull();
    expect(parseCycle("fortnightly")).toBeNull();
    for (const text of ["daily", "weekly", "monthly", "yearly", "2d", "6w", "3m", "5y"])
      expect(printCycle(parseCycle(text)!)).toBe(text);
  });
});

describe("nextOccurrence", () => {
  test("days and weeks", () => {
    expect(nextOccurrence("2026-12-30", parseCycle("3d")!)).toBe("2027-01-02");
    expect(nextOccurrence("2026-12-15", parseCycle("2w")!)).toBe("2026-12-29");
  });

  test("a month clamps to its last day and the anchor brings it back", () => {
    const monthly = parseCycle("monthly")!;
    expect(nextOccurrence("2027-01-31", monthly)).toBe("2027-02-28");
    expect(nextOccurrence("2028-01-31", monthly)).toBe("2028-02-29");
    expect(nextOccurrence("2027-02-28", monthly, 31)).toBe("2027-03-31");
    expect(nextOccurrence("2026-12-15", monthly)).toBe("2027-01-15");
  });

  test("years keep leap days where they can", () => {
    expect(nextOccurrence("2028-02-29", parseCycle("yearly")!)).toBe("2029-02-28");
    expect(nextOccurrence("2028-02-29", parseCycle("4y")!)).toBe("2032-02-29");
  });

  test("not a date gives nothing", () => {
    expect(nextOccurrence("soon", parseCycle("daily")!)).toBeNull();
  });

  test("the first date on or after a day", () => {
    const monthly = parseCycle("monthly")!;
    expect(nextOnOrAfter("2026-01-31", monthly, "2026-03-01")).toBe("2026-03-31");
    expect(nextOnOrAfter("2027-05-01", monthly, "2026-12-15")).toBe("2027-05-01");
  });
});

const dates = fc
  .date({ min: new Date("1990-01-01"), max: new Date("2090-01-01"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

law("a step of a cycle is strictly later, and a month step lands the right number of months on", {
  statement:
    "nextOccurrence is later than its date, a day or week step moves by exactly that many days, and a month or year step moves the month by exactly its count.",
  authority: "src/modules/notes/domain/recurrence.ts (the module's own contract)",
  limits: "Dates from 1990 to 2090 and the cycles daily, weekly, monthly, yearly, 2d, 5w, 3m, 2y.",
  inputs: fc.record({
    date: dates,
    text: fc.constantFrom("daily", "weekly", "monthly", "yearly", "2d", "5w", "3m", "2y"),
  }),
  runs: 500,
  check: ({ date, text }) => {
    const cycle = parseCycle(text)!;
    const next = nextOccurrence(date, cycle)!;
    expect(next > date).toBe(true);
    if (cycle.unit === "m" || cycle.unit === "y") {
      const months =
        (Number(next.slice(0, 4)) - Number(date.slice(0, 4))) * 12 +
        Number(next.slice(5, 7)) -
        Number(date.slice(5, 7));
      expect(months).toBe(cycle.unit === "m" ? cycle.every : cycle.every * 12);
    } else {
      const days = (Date.parse(next) - Date.parse(date)) / 86_400_000;
      expect(days).toBe(cycle.every * (cycle.unit === "w" ? 7 : 1));
    }
  },
});

describe("endedSchedule", () => {
  test("a template with every: and until: but no next: has ended; nothing else has", () => {
    const ended = endedSchedule(["kind:template", "every:monthly", "until:2027-01-01"]);
    expect(ended).toEqual({ cycle: { every: 1, unit: "m" }, until: "2027-01-01" });
    // Still running, no end, not a template, or not readable: no ended schedule.
    expect(
      endedSchedule(["kind:template", "every:monthly", "until:2027-01-01", "next:2026-12-01"]),
    ).toBeNull();
    expect(endedSchedule(["kind:template", "every:monthly"])).toBeNull();
    expect(endedSchedule(["every:monthly", "until:2027-01-01"])).toBeNull();
    expect(endedSchedule(["kind:template", "every:fortnightly", "until:2027-01-01"])).toBeNull();
    expect(endedSchedule(["kind:template", "every:daily", "until:soon"])).toBeNull();
  });
});
