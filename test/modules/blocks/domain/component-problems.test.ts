import { describe, expect, test } from "bun:test";

import { componentProblems } from "@/modules/blocks/domain/component-problems";
import { COMPONENT_DOCS } from "@/modules/blocks/domain/components";
import { closest } from "@/shared/domain/closest";

const block = (fence: string, ...lines: string[]) => ["```" + fence, ...lines, "```"].join("\n");
const places = (body: string) =>
  componentProblems(body).map(({ code, line, field, item }) =>
    [line, code, item && `item ${item}`, field].filter(Boolean).join(" "),
  );

describe("the problems of a note's blocks", () => {
  test("a block tells all of its mistakes at once, each on its line", () => {
    const body = [
      "# Notes",
      block(
        "pad-view",
        'query = "#a"',
        "limit = 0",
        'layuot = "list"',
        'sort = "-due"',
        "",
        "[groups.doing]",
        "limit = -1",
        "colour = 3",
        "",
        "[[highlight]]",
        'when = "due<today"',
        'tone = "danger"',
        'label = "late"',
        "",
        "[[highlight]]",
        'when = "sometime"',
        'tone = "purple"',
        'labell = "x"',
      ),
    ].join("\n");
    expect(places(body)).toEqual([
      "4 fieldInvalid limit",
      "5 fieldUnknown layuot",
      "6 fieldInvalid sort",
      "9 fieldInvalid groups.doing.limit",
      "10 fieldUnknown groups.doing.colour",
      // A field that isn't there is on the line of the table it belongs to.
      "17 fieldInvalid highlight[1].label",
      "18 fieldInvalid highlight[1].when",
      "19 fieldInvalid highlight[1].tone",
      "20 fieldUnknown highlight[1].labell",
    ]);
  });

  test("a row's components keep their own mistakes, by their place in it", () => {
    const body = block(
      "pad-row",
      "[[items]]",
      'type = "pad-stat"',
      'label = "A"',
      "",
      "[[items]]",
      'type = "pad-veiw"',
      "",
      "[[items]]",
      'type = "pad-view"',
      'query = "#a"',
      "limt = 3",
      "",
      "[[items.highlight]]",
      'when = "due<today"',
      'tone = "loud"',
      'label = "late"',
    );
    expect(places(body)).toEqual([
      "2 fieldMissing item 1 query",
      "7 componentUnknown item 2 type",
      "12 fieldUnknown item 3 limt",
      "16 fieldInvalid item 3 highlight[0].tone",
    ]);
    expect(componentProblems(body)[1]).toMatchObject({ suggestion: "pad-view" });
  });

  test("a block that still shows tells what it leaves out", () => {
    const problems = componentProblems(
      block("pad-view", 'query = "#a"', 'layout = "bord"', "limit = 80"),
    );
    expect(problems).toMatchObject([
      { code: "fieldIgnored", field: "layout", suggestion: "board", line: 3 },
      { code: "fieldIgnored", field: "limit", message: '"limit" is 50 at most, not 80.', line: 4 },
    ]);
  });

  test("a form's questions and what depends on their type", () => {
    const form = block(
      "pad-form",
      'title = "what"',
      "[[field]]",
      'name = "what"',
      'type = "txt"',
      "",
      "[[field]]",
      'name = "when"',
      'type = "text"',
      'default = "today"',
      'choices = ["a"]',
    );
    // The title names a question that doesn't read: one mistake, told once.
    expect(places(form)).toEqual([
      "5 fieldInvalid field[0].type",
      "10 fieldInvalid field[1].default",
      "11 fieldInvalid field[1].choices",
    ]);
  });

  test("a name or a version that isn't there, but not the text of another code block", () => {
    const body = [
      block("pad-totla", 'query = "#a"'),
      block("pad-stat v9", 'label = "x"'),
      block("toml", 'limt = "3"'),
      ["````md", block("pad-nope"), "````"].join("\n"),
    ].join("\n");
    expect(componentProblems(body)).toMatchObject([
      { code: "componentUnknown", component: "pad-totla", suggestion: "pad-total", line: 1 },
      { code: "componentVersion", component: "pad-stat", accepted: ["v1"], line: 4 },
    ]);
  });

  test("no documented example has one, and none is found for a block in the older format", () => {
    for (const { examples } of COMPONENT_DOCS)
      for (const { block: example } of examples)
        expect([example, componentProblems(example)]).toEqual([example, []]);
    expect(componentProblems(block("pad-view", "query: #todo", "layout: board"))).toEqual([]);
  });

  test("every field the parser reads is one the registry lists", () => {
    // A field missing from the registry would be told as unknown while it works.
    const everything = block(
      "pad-view",
      'query = "#a"',
      'view = "Inbox"',
      'layout = "board"',
      "limit = 5",
      'group = "status:"',
      'columns = ["a"]',
      'none = "hide"',
      'sort = "due desc"',
      'rows = "space"',
      'properties = ["due"]',
      'table_columns = ["updated"]',
      'table_narrow = "scroll"',
      'totals = ["N = count()"]',
      'formulas = ["x = 1"]',
      'tz = "UTC"',
      "[groups.a]",
      "limit = 1",
      "latest = 1",
      "[[highlight]]",
      'when = "= x > 1"',
      'on = "x"',
      'tone = "danger"',
      'label = "l"',
      'style = "chip"',
      'icon = "clock"',
    );
    expect(componentProblems(everything)).toEqual([]);
  });
});

test("the closest name is one a slip away, never just any name", () => {
  const names = ["limit", "layout", "label"];
  expect(closest("limt", names)).toBe("limit");
  expect(closest("LAYUOT", names)).toBe("layout");
  expect(closest("colour", names)).toBeUndefined();
  expect(closest("", names)).toBeUndefined();
  expect(closest("limit".repeat(50), names)).toBeUndefined();
});
