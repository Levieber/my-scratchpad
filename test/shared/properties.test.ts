import { describe, expect, test } from "bun:test";

import {
  CLOSE_DAYS,
  dayIn,
  deadlineOf,
  isHalfCondition,
  isTimeZone,
  matcherOf,
  parseCondition,
  propertyOf,
  readValue,
  sortNotes,
} from "@/shared/properties";

describe("readValue", () => {
  test("a date is a real calendar day spelled YYYY-MM-DD", () => {
    expect(readValue("2026-12-20")).toEqual({ type: "date", date: "2026-12-20" });
    expect(readValue("2028-02-29")).toEqual({ type: "date", date: "2028-02-29" });
    for (const text of ["2026-02-29", "2026-13-01", "2026-1-2"])
      expect(readValue(text).type).toBe("text");
  });

  test("a number, with a decimal point", () => {
    expect(readValue("42")).toEqual({ type: "number", number: 42 });
    expect(readValue("-42.50")).toEqual({ type: "number", number: -42.5 });
    for (const text of ["1.", ".5", "--1", "1,5", "1e3", "+1", ""])
      expect(readValue(text).type).toBe("text");
  });

  test("money is an ISO 4217 code and then a number", () => {
    expect(readValue("brl-42.50")).toEqual({ type: "money", currency: "brl", number: -42.5 });
    expect(readValue("usd1200")).toEqual({ type: "money", currency: "usd", number: 1200 });
    for (const text of ["abc12", "brl", "brl-", "brlx1"]) expect(readValue(text).type).toBe("text");
  });
});

test("a property is a prefix and its value", () => {
  expect(propertyOf("amount:brl-42.50")).toEqual({ name: "amount", value: "brl-42.50" });
  expect(propertyOf("a:b:c")).toEqual({ name: "a", value: "b:c" });
  for (const tag of ["plain", ":x", "x:"]) expect(propertyOf(tag)).toBeNull();
});

describe("conditions", () => {
  const matches = (pattern: string, tag: string, today = "2026-12-13") =>
    matcherOf(parseCondition(pattern)!, today)(tag);

  test("only a readable operand makes a comparison", () => {
    for (const pattern of ["a<b", "a<", "amount:brl<0", "status:done", "<3", "a<999999999d"])
      expect(parseCondition(pattern)).toBeNull();
  });

  test("an arrow is a tag, not a comparison being typed", () => {
    for (const pattern of ["a<", "a<=", "a>"]) expect(isHalfCondition(pattern)).toBe(true);
    for (const pattern of ["a->", "=>", "a<b"]) expect(isHalfCondition(pattern)).toBe(false);
  });

  test("numbers and money", () => {
    expect(matches("pages>=300", "pages:300")).toBe(true);
    expect(matches("pages>300", "pages:300")).toBe(false);
    expect(matches("amount<0", "amount:brl-1")).toBe(true);
    expect(matches("amount<0", "amount:usd-1")).toBe(true);
    expect(matches("amount<brl-100", "amount:brl-101")).toBe(true);
    expect(matches("amount<brl-100", "amount:usd-101")).toBe(false);
    expect(matches("amount<brl-100", "amount:-101")).toBe(false);
    expect(matches("amount<0", "amount:2000-01-01")).toBe(false);
    expect(matches("amount<0", "other:-1")).toBe(false);
  });

  test("dates, absolute and relative to today", () => {
    expect(matches("due<2026-12-20", "due:2026-12-19")).toBe(true);
    expect(matches("due<today", "due:2026-12-12")).toBe(true);
    expect(matches("due<today", "due:2026-12-13")).toBe(false);
    expect(matches("due<=7d", "due:2026-12-20")).toBe(true);
    expect(matches("due<=7d", "due:2026-12-21")).toBe(false);
    expect(matches("due>=-13d", "due:2026-11-30")).toBe(true);
    expect(matches("due<today", "due:12")).toBe(false);
  });

  test("ranges, the week starting on Monday", () => {
    // 2026-12-13 is a Sunday: its week is the 7th to the 13th.
    expect(matches("date:this-week", "date:2026-12-07")).toBe(true);
    expect(matches("date:this-week", "date:2026-12-06")).toBe(false);
    expect(matches("date:this-week", "date:2026-12-14")).toBe(false);
    expect(matches("date:this-month", "date:2026-12-31")).toBe(true);
    expect(matches("date:last-month", "date:2026-11-01")).toBe(true);
    expect(matches("date:last-month", "date:2025-12-31", "2026-01-05")).toBe(true);
    expect(matches("date:this-year", "date:2026-01-01")).toBe(true);
    // A tag spelled that way is still found.
    expect(matches("date:this-week", "date:this-week")).toBe(true);
  });
});

test("today is read in a time zone", () => {
  const now = Date.parse("2026-12-13T01:00:00Z");
  expect(dayIn("UTC", now)).toBe("2026-12-13");
  expect(dayIn("America/Sao_Paulo", now)).toBe("2026-12-12");
  expect(isTimeZone("Asia/Tokyo")).toBe(true);
  expect(isTimeZone("Mars/Olympus")).toBe(false);
});

describe("sortNotes", () => {
  const notes = [
    ["none"],
    ["p:usd5"],
    ["p:10"],
    ["p:brl7"],
    ["p:2"],
    ["p:2026-01-02"],
    ["p:high"],
    ["p:brl-1", "p:brl100"],
    ["p:2025-01-01"],
  ].map((tags) => ({ tags }));
  const order = (desc: boolean) => sortNotes(notes, { by: "p", desc }).map((n) => n.tags[0]);

  test("dates, numbers, money by currency, text, then notes without it", () => {
    expect(order(false)).toEqual([
      "p:2025-01-01",
      "p:2026-01-02",
      "p:2",
      "p:10",
      "p:brl-1",
      "p:brl7",
      "p:usd5",
      "p:high",
      "none",
    ]);
  });

  test("descending turns the values round, not the groups", () => {
    expect(order(true)).toEqual([
      "p:2026-01-02",
      "p:2025-01-01",
      "p:10",
      "p:2",
      "p:brl7",
      "p:brl-1",
      "p:usd5",
      "p:high",
      "none",
    ]);
  });
});

describe("deadlineOf", () => {
  const today = "2026-05-10";
  const state = (tags: string[]) => deadlineOf(tags, "due", today);

  test("a past day is overdue, today and the next three days are close, later is neither", () => {
    expect(CLOSE_DAYS).toBe(3);
    expect(state(["due:2026-05-09"])).toBe("overdue");
    expect(state(["due:2026-05-10"])).toBe("close");
    expect(state(["due:2026-05-13"])).toBe("close");
    expect(state(["due:2026-05-14"])).toBeNull();
  });

  test("works across a month's end", () => {
    expect(deadlineOf(["due:2026-03-03"], "due", "2026-02-28")).toBe("close");
    expect(deadlineOf(["due:2026-03-04"], "due", "2026-02-28")).toBeNull();
  });

  test("only a date of that property counts", () => {
    expect(state(["due:soon"])).toBeNull();
    expect(state(["due:5"])).toBeNull();
    expect(state(["start:2026-05-01"])).toBeNull();
    expect(state(["plain"])).toBeNull();
  });
});
