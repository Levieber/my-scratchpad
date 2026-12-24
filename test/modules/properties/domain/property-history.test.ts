import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { dayRange, rawValue, readValue } from "@/modules/properties/domain/properties";
import {
  isRise,
  propertyChanges,
  selectChanges,
  type TaggedRevision,
} from "@/modules/properties/domain/property-history";

const revision = (
  id: number,
  tags: string[],
  at = "2026-03-01T12:00:00.000Z",
  author = "human",
) => ({
  id,
  tags,
  author,
  updated_at: at,
});

const changes = (revisions: TaggedRevision[], options = {}) =>
  propertyChanges(revisions, "rent", { timeZone: "UTC", ...options });

describe("propertyChanges", () => {
  test("a row for each time the value was set, changed or cleared, and no other", () => {
    const rows = changes([
      revision(1, ["home"]),
      revision(2, ["home", "rent:brl1000.05"]),
      revision(3, ["home", "rent:brl1000.05", "next:2026-04-01"]),
      revision(4, ["home", "rent:brl1200.10"]),
      revision(5, ["home"]),
      revision(6, ["home", "rent:brl900"]),
    ]);
    expect(rows.map((r) => [r.revision, r.value, r.delta])).toEqual([
      [2, "brl1000.05", null],
      [4, "brl1200.10", "brl200.05"],
      [5, null, null],
      [6, "brl900", null],
    ]);
  });

  test("a delta only between numbers, or money of one currency", () => {
    const rows = changes(
      ["0.3", "0.1", "brl10", "usd12", "usd-2.5", "2026-01-01", "a lot"].map((v, i) =>
        revision(i + 1, [`rent:${v}`]),
      ),
    );
    expect(rows.map((r) => r.delta)).toEqual([null, "-0.2", null, null, "usd-14.50", null, null]);
  });

  test("dated by the date property when it holds a date, else the day saved in the zone", () => {
    const saved = "2026-03-01T01:00:00.000Z";
    const rows = changes(
      [
        revision(1, ["rent:1", "effective:2026-05-01"], saved),
        revision(2, ["rent:2", "effective:soon"], saved),
        revision(3, ["rent:3"], saved),
      ],
      { dateProperty: "effective", timeZone: "America/Sao_Paulo" },
    );
    expect(rows.map((r) => r.date)).toEqual(["2026-05-01", "2026-02-28", "2026-02-28"]);
  });

  test("filters keep the delta from the value before the window", () => {
    const all = changes([
      revision(1, ["rent:10"], "2025-12-01T12:00:00Z"),
      revision(2, ["rent:15"], "2026-01-01T12:00:00Z", "schedule"),
      revision(3, ["rent:12"], "2026-02-01T12:00:00Z"),
    ]);
    const shown = (query: object) =>
      selectChanges(all, { order: "desc", limit: 50, ...query }).map((r) => [r.value, r.delta]);
    expect(shown({ since: "2026-01-01", until: "2026-01-31" })).toEqual([["15", "5"]]);
    expect(shown({ author: "schedule" })).toEqual([["15", "5"]]);
    expect(shown({ author: "Schedule" })).toEqual([["15", "5"]]);
    expect(shown({ limit: 1 })).toEqual([["12", "-3"]]);
    expect(shown({ order: "asc", limit: 2 })).toEqual([
      ["10", null],
      ["15", "5"],
    ]);
  });
});

test("only a rise is said with a +", () => {
  expect(["2", "0.5", "brl0.50"].map(isRise)).toEqual([true, true, true]);
  expect(["-2", "brl-0.50", "0", "0.00", "brl0.00"].map(isRise)).toEqual(Array(5).fill(false));
});

test("dayRange reads a day or a named range", () => {
  expect(dayRange("2026-02-03", "2026-12-16")).toEqual(["2026-02-03", "2026-02-03"]);
  expect(dayRange("this-year", "2026-12-16")).toEqual(["2026-01-01", "2026-12-31"]);
  expect(dayRange("last-month", "2026-01-16")).toEqual(["2025-12-01", "2025-12-31"]);
  expect(dayRange("2026-02-30", "2026-12-16")).toBeNull();
  expect(dayRange("yesterday", "2026-12-16")).toBeNull();
});

const cents = fc.integer({ min: -100_000_000, max: 100_000_000 });
const tagsOf = fc.oneof(
  fc.constant([] as string[]),
  cents.map((c) => [`rent:brl${(c / 100).toFixed(2)}`]),
  fc.constantFrom<string[]>(
    ["rent:brl10"],
    ["rent:brl10", "next:2026-01-01"],
    ["rent:usd5"],
    ["rent:x"],
  ),
);
const histories = fc
  .array(fc.tuple(tagsOf, fc.integer({ min: 0, max: 60 })), { maxLength: 30 })
  .map((all) =>
    all.map(([tags, day], i) =>
      revision(i + 1, tags, new Date(Date.UTC(2026, 0, 1 + day, 12)).toISOString()),
    ),
  );

law("property history", {
  statement:
    "each row is a change of the value its revision holds, deltas add up, and asc is desc reversed",
  authority: "GET /api/notes/{id}/properties/{name}/history (docs/http.md)",
  limits: "one currency of money and text; dates read from the saved time in UTC",
  inputs: histories,
  check: (revisions) => {
    const rows = changes(revisions);
    let before: string | null = null;
    for (const row of rows) {
      expect(row.value).not.toBe(before);
      expect(row.value).toBe(rawValue(revisions[row.revision - 1]!.tags, "rent"));
      if (row.delta !== null) {
        const [from, to, delta] = [before!, row.value!, row.delta].map((v) => readValue(v));
        if (from!.type !== "money" || to!.type !== "money" || delta!.type !== "money")
          throw new Error("a delta between values that aren't money");
        expect(Math.round(from!.number * 100) + Math.round(delta!.number * 100)).toBe(
          Math.round(to!.number * 100),
        );
      }
      before = row.value;
    }
    const all = { limit: 500 };
    expect(selectChanges(rows, { ...all, order: "asc" }).toReversed()).toEqual(
      selectChanges(rows, { ...all, order: "desc" }),
    );
  },
});
