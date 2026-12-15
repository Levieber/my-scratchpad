import { describe, expect, test } from "bun:test";

import { DEFAULT_GROUP_BY } from "@/shared/layouts";
import {
  formatValue,
  readDeadline,
  readProperties,
  shownProperties,
  shownProperty,
  withDeadline,
  withoutShown,
} from "@/web/lib/view-properties";

const note = (tags: string[], done = 0, total = 0) => ({ tags, progress: { done, total } });
const context = { deadline: "due", groupBy: DEFAULT_GROUP_BY, today: "2026-05-10" };

describe("view properties", () => {
  test("reads the stored options, ignoring what this app can't use", () => {
    expect(readProperties(["a", "b", "a", 3, ""])).toEqual(["a", "b"]);
    expect(readProperties("a")).toEqual([]);
    expect(readDeadline("due")).toBe("due");
    expect(readDeadline("")).toBeNull();
    expect(readDeadline(3)).toBeNull();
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
    const shown = shownProperties(n, { ...context, properties: ["amount", "date", "category"] });
    expect(shown.map((p) => p.name)).toEqual(["amount", "category"]);
  });

  test("only the deadline property is highlighted", () => {
    const n = note(["due:2026-05-09", "start:2026-05-01"]);
    expect(shownProperty(n, "due", context)?.state).toBe("overdue");
    expect(shownProperty(n, "start", context)?.state).toBeNull();
    expect(shownProperty(note(["due:2026-05-12"]), "due", context)?.state).toBe("close");
    expect(shownProperty(note(["due:2026-06-12"]), "due", context)?.state).toBeNull();
  });

  test("a note in the done group isn't highlighted", () => {
    expect(
      shownProperty(note(["due:2026-05-01", "status:done"]), "due", context)?.state,
    ).toBeNull();
    expect(shownProperty(note(["due:2026-05-01", "status:doing"]), "due", context)?.state).toBe(
      "overdue",
    );
  });

  test("the deadline is shown even when the view doesn't list it", () => {
    expect(withDeadline(["amount"], "due")).toEqual(["amount", "due"]);
    expect(withDeadline(["due", "amount"], "due")).toEqual(["due", "amount"]);
    expect(withDeadline(["amount"], null)).toEqual(["amount"]);
  });

  test("tags of the properties shown aren't repeated in a tag list", () => {
    const tags = ["launch", "due:2026-05-10", "amount:12", "status:doing"];
    expect(withoutShown(tags, ["due", "amount"])).toEqual(["launch", "status:doing"]);
    expect(withoutShown(tags, [])).toEqual(tags);
  });
});
