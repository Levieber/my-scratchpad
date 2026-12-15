import { describe, expect, test } from "bun:test";

import { DEFAULT_GROUP_BY } from "@/shared/layouts";
import {
  formatValue,
  propertyContextOf,
  readHighlight,
  readProperties,
  shownProperties,
  shownProperty,
  withoutShown,
} from "@/web/lib/view-properties";

const note = (tags: string[], done = 0, total = 0) => ({ tags, progress: { done, total } });
const overdue = { when: "due<today", tone: "danger", label: "overdue" } as const;
const soon = { when: "due<=3d", tone: "warning", label: "due soon" } as const;
// Judged on today's date, whatever the day the test runs.
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const context = (properties: unknown, highlight: unknown = [overdue, soon]) =>
  propertyContextOf({ properties, highlight, groupBy: DEFAULT_GROUP_BY, zone: "UTC" });

describe("view properties", () => {
  test("reads the stored options, ignoring what this app can't use", () => {
    expect(readProperties(["a", "b", "a", 3, ""])).toEqual(["a", "b"]);
    expect(readProperties("a")).toEqual([]);
    expect(
      readHighlight([overdue, { when: "x", tone: "loud", label: "y" }, 3, { when: "x" }]),
    ).toEqual([overdue]);
    expect(readHighlight("due")).toEqual([]);
  });

  test("numbers and money are numeric, dates and text are not", () => {
    expect(formatValue("42").numeric).toBe(true);
    expect(formatValue("brl-42.5").numeric).toBe(true);
    expect(formatValue("brl-42.5").text).toContain("42");
    expect(formatValue("2026-05-10").numeric).toBe(false);
    expect(formatValue("2026-05-10").text).toContain("2026");
    expect(formatValue("food")).toEqual({ text: "food", numeric: false });
  });

  test("a view shows its properties in its order, leaving out those a note lacks", () => {
    const n = note(["category:food", "amount:12", "x"]);
    const shown = shownProperties(n, context(["amount", "date", "category"], []));
    expect(shown.map((p) => p.name)).toEqual(["amount", "category"]);
  });

  test("a property only a rule names is shown too, after those listed", () => {
    expect(context(["amount"]).properties).toEqual(["amount", "due"]);
    expect(context(["due", "amount"]).properties).toEqual(["due", "amount"]);
  });

  test("a value meets the first rule that holds, and only on the property the rule names", () => {
    const c = context(["due", "start"]);
    const n = note([`due:${day(-1)}`, `start:${day(-9)}`]);
    expect(shownProperty(n, "due", c)?.highlight?.label).toBe("overdue");
    expect(shownProperty(n, "start", c)?.highlight).toBeNull();
    expect(shownProperty(note([`due:${day(2)}`]), "due", c)?.highlight?.label).toBe("due soon");
    expect(shownProperty(note([`due:${day(30)}`]), "due", c)?.highlight).toBeNull();
  });

  test("a note in the done group isn't highlighted", () => {
    const c = context(["due"]);
    expect(shownProperty(note([`due:${day(-5)}`, "status:done"]), "due", c)?.highlight).toBeNull();
    expect(
      shownProperty(note([`due:${day(-5)}`, "status:doing"]), "due", c)?.highlight?.label,
    ).toBe("overdue");
  });

  test("a note with two values of a property is judged by the one shown", () => {
    const n = note(["due:soon", `due:${day(-5)}`]);
    expect(shownProperty(n, "due", context(["due"]))?.highlight).toBeNull();
  });

  test("tags of the properties shown aren't repeated in a tag list", () => {
    const tags = ["launch", "due:2026-05-10", "amount:12", "status:doing"];
    expect(withoutShown(tags, ["due", "amount"])).toEqual(["launch", "status:doing"]);
    expect(withoutShown(tags, [])).toEqual(tags);
  });
});
