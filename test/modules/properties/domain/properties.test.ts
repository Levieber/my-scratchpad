import { describe, expect, test } from "bun:test";

import {
  compileRules,
  isHalfCondition,
  joinMoney,
  matcherOf,
  parseCondition,
  propertyOf,
  readSort,
  readValue,
  ruleFor,
  sortNotes,
  splitMoney,
} from "@/modules/properties/domain/properties";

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

describe("splitMoney and joinMoney", () => {
  test("splits stored values, partial drafts and plain defaults without losing the sign or currency", () => {
    expect(splitMoney("", "brl")).toEqual({ currency: "brl", amount: "" });
    expect(splitMoney("brl-42.50", "usd")).toEqual({ currency: "brl", amount: "-42.50" });
    expect(splitMoney("BRL42.50", "usd")).toEqual({ currency: "brl", amount: "42.50" });
    expect(splitMoney("brl-", "usd")).toEqual({ currency: "brl", amount: "-" });
    expect(splitMoney("-50", "brl")).toEqual({ currency: "brl", amount: "-50" });
    expect(splitMoney("50", "brl")).toEqual({ currency: "brl", amount: "50" });
    expect(splitMoney("abc", "brl")).toEqual({ currency: "brl", amount: "abc" });
  });

  test("joins a currency and amount, keeping a typed currency instead of doubling it", () => {
    expect(joinMoney("brl", "")).toBe("");
    expect(joinMoney("brl", "42.50")).toBe("brl42.50");
    expect(joinMoney("brl", "-42.50")).toBe("brl-42.50");
    expect(joinMoney("brl", "-")).toBe("brl-");
    expect(joinMoney("brl", "brl42.50")).toBe("brl42.50");
    expect(joinMoney("brl", "USD-10")).toBe("usd-10");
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

  test("abs compares a number's magnitude, whatever its sign", () => {
    for (const tag of ["amount:20", "amount:-20", "amount:brl20", "amount:brl-20"])
      expect(matches("abs(amount)=20", tag)).toBe(true);
    expect(matches("abs(amount)=20", "amount:21")).toBe(false);
    expect(matches("abs(amount)>20", "amount:-21")).toBe(true);
    expect(matches("abs(amount)>20", "amount:-20")).toBe(false);
    expect(matches("abs(amount)>=100", "amount:usd-100")).toBe(true);
    expect(matches("abs(amount)<5", "amount:-4")).toBe(true);
    expect(matches("abs(amount)<=5", "amount:-6")).toBe(false);
    expect(matches("abs(amount)>0", "other:-6")).toBe(false);
  });

  test("abs given money matches that currency only", () => {
    expect(matches("abs(amount)>=brl100", "amount:brl-100")).toBe(true);
    expect(matches("abs(amount)>=brl100", "amount:usd-100")).toBe(false);
    expect(matches("abs(amount)>=brl100", "amount:-100")).toBe(false);
  });

  test("abs ignores values that aren't numbers", () => {
    expect(matches("abs(due)>0", "due:2026-12-19")).toBe(false);
    expect(matches("abs(due)>=0", "due:soon")).toBe(false);
  });

  test("abs needs a number or money operand; a plain `=` stays a tag", () => {
    for (const pattern of [
      "abs(amount)>soon",
      "abs(amount)>2026-12-20",
      "abs(amount)>today",
      "abs(amount)>",
      "abs(amount)=",
      "abs()>1",
      "abs(a:b)>1",
      "amount=20",
      "a=b",
    ])
      expect(parseCondition(pattern)).toBeNull();
  });

  test("a half-typed abs comparison is not a tag", () => {
    for (const pattern of ["abs(amount)>", "abs(amount)>=", "abs(amount)="])
      expect(isHalfCondition(pattern)).toBe(true);
    expect(isHalfCondition("abs(amount)=20")).toBe(false);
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

describe("readSort", () => {
  test("a property, or abs of one, either way round", () => {
    expect(readSort("due")).toEqual({ by: "due", desc: false });
    expect(readSort("-due")).toEqual({ by: "due", desc: true });
    expect(readSort("abs(amount)")).toEqual({ by: "amount", desc: false, abs: true });
    expect(readSort("-ABS(Amount)")).toEqual({ by: "amount", desc: true, abs: true });
    for (const text of ["", "abs()", "abs(a:b)", "abs(a", "--due"])
      expect(readSort(text)).toBeNull();
  });
});

describe("sortNotes by abs", () => {
  const notes = [
    "none",
    "amount:-30",
    "amount:10",
    "amount:brl-5",
    "amount:brl40",
    "amount:usd-1",
    "amount:2026-01-01",
  ].map((tag) => ({ tags: [tag] }));
  const order = (desc: boolean) =>
    sortNotes(notes, { by: "amount", desc, abs: true }).map((n) => n.tags[0]);

  test("by magnitude, money still grouped by currency, notes without a number last", () => {
    expect(order(false)).toEqual([
      "amount:10",
      "amount:-30",
      "amount:brl-5",
      "amount:brl40",
      "amount:usd-1",
      "none",
      "amount:2026-01-01",
    ]);
  });

  test("descending reverses values within each group", () => {
    expect(order(true)).toEqual([
      "amount:-30",
      "amount:10",
      "amount:brl40",
      "amount:brl-5",
      "amount:usd-1",
      "none",
      "amount:2026-01-01",
    ]);
  });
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

describe("highlight rules", () => {
  const today = "2026-05-10";
  const rules = compileRules(
    [
      { when: "due<today", tone: "danger", label: "overdue" },
      { when: "due<=3d", tone: "warning", label: "due soon" },
      { when: "amount>1000", tone: "warning", label: "large" },
      { when: "not a comparison", tone: "danger", label: "never" },
    ],
    today,
  );
  const label = (name: string, value: string) => ruleFor(rules, name, value)?.label ?? null;

  test("the first rule a value meets wins: a past day is overdue, then close within 3 days", () => {
    expect(label("due", "2026-05-09")).toBe("overdue");
    expect(label("due", "2026-05-10")).toBe("due soon");
    expect(label("due", "2026-05-13")).toBe("due soon");
    expect(label("due", "2026-05-14")).toBeNull();
  });

  test("works across a month's end", () => {
    const march = compileRules([{ when: "due<=3d", tone: "warning", label: "soon" }], "2026-02-28");
    expect(ruleFor(march, "due", "2026-03-03")?.label).toBe("soon");
    expect(ruleFor(march, "due", "2026-03-04")).toBeNull();
  });

  test("any property, any comparison search knows: an amount over a number", () => {
    expect(label("amount", "brl1500")).toBe("large");
    expect(label("amount", "1500")).toBe("large");
    expect(label("amount", "brl900")).toBeNull();
  });

  test("a rule applies to its own property, and only to values it can compare", () => {
    expect(label("start", "2026-05-01")).toBeNull();
    expect(label("due", "soon")).toBeNull();
    expect(label("due", "5")).toBeNull();
  });

  test("a rule that isn't a property comparison is left out", () => {
    expect([...rules.keys()].toSorted()).toEqual(["amount", "due"]);
  });
});
