import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "@test/support";

import {
  COMPONENT_DOCS,
  COMPONENT_NAMES,
  componentErrorsInBody,
  componentsCatalog,
  parseComponentBlock,
  progressLines,
  statQueriesIn,
  viewsIn,
} from "@/shared/components";
import { EMBED_LIMITS, embedOptions } from "@/shared/embeds";
import { DIALECT_VERSION } from "@/shared/markdown";

describe("component registry", () => {
  test("lists pad-view, pad-stat, pad-total, pad-chart, pad-form, pad-input and pad-row with fields and canonical TOML examples", () => {
    const catalog = componentsCatalog();
    expect(catalog.dialect_version).toBe(DIALECT_VERSION);
    expect(catalog.format).toBe("toml");
    expect(catalog.rules.some((r) => r.includes("#"))).toBe(true);
    expect(catalog.components.map((c) => c.name)).toEqual([...COMPONENT_NAMES]);
    expect(COMPONENT_NAMES).toEqual([
      "pad-view",
      "pad-stat",
      "pad-total",
      "pad-progress",
      "pad-history",
      "pad-chart",
      "pad-form",
      "pad-input",
      "pad-row",
    ]);

    for (const spec of catalog.components) {
      expect(spec.fields.length).toBeGreaterThan(0);
      expect(spec.examples.length).toBeGreaterThan(0);
      for (const example of spec.examples) {
        // Every canonical example in the registry parses cleanly through the real parser.
        const match = /^```(\S+)(?:[ \t]+([^\n]*))?\n([\s\S]*?)\n```$/.exec(example.block.trim());
        expect([spec.name, example.title, Boolean(match)]).toEqual([
          spec.name,
          example.title,
          true,
        ]);
        const [, lang, meta, code] = match!;
        const parsed = parseComponentBlock(lang, meta, code!);
        expect([spec.name, example.title, parsed.status]).toEqual([spec.name, example.title, "ok"]);
      }
    }
  });

  test("parses unversioned pad-view in TOML by default, keeps legacy v1 key: value working, and accepts explicit v1/v2", () => {
    const v1 = parseComponentBlock("pad-view", undefined, "query: #todo\nlayout: grid\nlimit: 5");
    expect(v1).toEqual({
      status: "ok",
      component: {
        type: "pad-view",
        version: 1,
        data: { query: "#todo", layout: "grid", limit: 5 },
      },
    });

    const explicitV1 = parseComponentBlock("pad-view", "v1", "query: #todo");
    expect(explicitV1).toEqual({
      status: "ok",
      component: {
        type: "pad-view",
        version: 1,
        data: { query: "#todo", limit: EMBED_LIMITS.default },
      },
    });

    const unversionedToml = parseComponentBlock(
      "pad-view",
      undefined,
      [
        'query = "#launch #status:doing"',
        'layout = "board"',
        'group = "status:"',
        'columns = ["todo", "#Doing", "done"]',
        'none = "hide"',
        'sort = "updated desc"',
        'rows = "space"',
        "limit = 20",
        "[groups.doing]",
        "limit = 2",
        "[groups.done]",
        "latest = 10",
      ].join("\n"),
    );
    expect(unversionedToml).toEqual({
      status: "ok",
      component: {
        type: "pad-view",
        version: 2,
        data: {
          query: "#launch #status:doing",
          layout: "board",
          group: "status:",
          columns: ["todo", "doing", "done"],
          none: "hide",
          sort: { by: "updated", desc: true },
          rows: "space",
          limit: 20,
          groups: { doing: { limit: 2 }, done: { latest: 10 } },
        },
      },
    });
    const sorted = (sort: string) => {
      const parsed = parseComponentBlock("pad-view", undefined, `query = "#x"\nsort = ${sort}`);
      return parsed.status === "ok" && parsed.component.type === "pad-view"
        ? parsed.component.data.sort
        : "refused";
    };
    expect(sorted('"due"')).toEqual({ by: "due", desc: false });
    expect(sorted('"Abs(Amount) DESC"')).toEqual({ by: "abs(amount)", desc: true });
    for (const bad of ['"-due"', '"a:b"', '"due sideways"', '"due desc more"', "3"])
      expect(sorted(bad)).toBe("refused");
    if (unversionedToml.status === "ok" && unversionedToml.component.type === "pad-view") {
      expect(embedOptions(unversionedToml.component.data)).toEqual({
        groupBy: {
          by: "prefix",
          prefix: "status:",
          columns: ["todo", "doing", "done"],
          hideNone: true,
        },
        sort: { by: "updated", desc: true },
        rowsBy: "space",
        groups: { doing: { limit: 2 }, done: { latest: 10 } },
      });
    }

    const explicitV2 = parseComponentBlock("pad-view", "v2", 'query = "#launch"');
    expect(explicitV2).toEqual({
      status: "ok",
      component: {
        type: "pad-view",
        version: 2,
        data: { query: "#launch", limit: EMBED_LIMITS.default },
      },
    });
  });

  test("clamps pad-view v2 limit and preserves forward-compatible unknown keys", () => {
    const parsed = parseComponentBlock(
      "pad-view",
      "v2",
      'view = "Launch board"\nlimit = 500\nfuture_option = true',
    );
    expect(parsed).toEqual({
      status: "ok",
      component: {
        type: "pad-view",
        version: 2,
        data: { view: "Launch board", limit: EMBED_LIMITS.most },
      },
    });
  });

  test("parses pad-stat with label and query", () => {
    const parsed = parseComponentBlock(
      "pad-stat",
      undefined,
      'label = "Open tasks"\nquery = "#launch #status:todo"',
    );
    expect(parsed).toEqual({
      status: "ok",
      component: {
        type: "pad-stat",
        version: 1,
        data: { label: "Open tasks", query: "#launch #status:todo" },
      },
    });
  });

  test("parses pad-row nesting pad-stat and pad-view items", () => {
    const parsed = parseComponentBlock(
      "pad-row",
      undefined,
      [
        "[[items]]",
        'type = "pad-stat"',
        'label = "Open"',
        'query = "#todo"',
        "",
        "[[items]]",
        'type = "pad-view"',
        'query = "#doing"',
        'layout = "list"',
      ].join("\n"),
    );
    expect(parsed).toEqual({
      status: "ok",
      component: {
        type: "pad-row",
        version: 1,
        data: {
          items: [
            { type: "pad-stat", version: 1, data: { label: "Open", query: "#todo" } },
            {
              type: "pad-view",
              version: 2,
              data: { query: "#doing", layout: "list", limit: EMBED_LIMITS.default },
            },
          ],
        },
      },
    });
    if (parsed.status === "ok") {
      expect(viewsIn([parsed.component])).toEqual([
        { query: "#doing", layout: "list", limit: EMBED_LIMITS.default },
      ]);
      expect(statQueriesIn([parsed.component])).toEqual(["#todo"]);
    }
  });

  test("returns unknown for unknown components or newer/invalid fence versions", () => {
    expect(parseComponentBlock("pad-future", undefined, 'a = "b"')).toEqual({ status: "unknown" });
    expect(parseComponentBlock("toml", undefined, 'a = "b"')).toEqual({ status: "unknown" });
    expect(parseComponentBlock("pad-view", "v3", 'query = "x"')).toEqual({ status: "unknown" });
    expect(parseComponentBlock("pad-view", "beta", 'query = "x"')).toEqual({ status: "unknown" });
    expect(parseComponentBlock("pad-stat", "v2", 'label = "x"\nquery = "y"')).toEqual({
      status: "unknown",
    });
    expect(parseComponentBlock("pad-row", "v2", "[[items]]")).toEqual({ status: "unknown" });
  });

  test("returns structured errors for TOML parse failures, unquoted #, and invalid fields", () => {
    const hashErr = parseComponentBlock("pad-stat", undefined, 'label = "Open"\nquery = #todo');
    expect(hashErr).toMatchObject({
      status: "error",
      name: "pad-stat",
      version: 1,
      error: { kind: "toml", line: 2, unquotedHash: true },
    });

    const viewHashErr = parseComponentBlock("pad-view", undefined, "query = #todo");
    expect(viewHashErr).toMatchObject({
      status: "error",
      name: "pad-view",
      version: 2,
      error: { kind: "toml", line: 1, unquotedHash: true },
    });

    const missingLabel = parseComponentBlock("pad-stat", undefined, 'query = "#todo"');
    expect(missingLabel).toEqual({
      status: "error",
      name: "pad-stat",
      version: 1,
      error: { kind: "missingField", field: "label" },
    });

    const missingQuery = parseComponentBlock("pad-view", "v2", 'layout = "list"');
    expect(missingQuery).toEqual({
      status: "error",
      name: "pad-view",
      version: 2,
      error: { kind: "missingOneOf", fields: ["query", "view"] },
    });

    const badLimit = parseComponentBlock("pad-view", "v2", 'query = "x"\nlimit = "ten"');
    expect(badLimit).toMatchObject({
      status: "error",
      name: "pad-view",
      version: 2,
      error: { kind: "invalidField", field: "limit" },
    });

    const nestedRow = parseComponentBlock("pad-row", undefined, '[[items]]\ntype = "pad-row"');
    expect(nestedRow).toEqual({
      status: "error",
      name: "pad-row",
      version: 1,
      error: { kind: "nestedRow", item: 1 },
    });

    const unknownItem = parseComponentBlock("pad-row", undefined, '[[items]]\ntype = "pad-pie"');
    expect(unknownItem).toEqual({
      status: "error",
      name: "pad-row",
      version: 1,
      error: { kind: "unknownItemType", item: 1, itemType: "pad-pie" },
    });

    const emptyRow = parseComponentBlock("pad-row", undefined, "items = []");
    expect(emptyRow).toEqual({
      status: "error",
      name: "pad-row",
      version: 1,
      error: { kind: "emptyItems" },
    });
  });

  test("componentErrorsInBody finds parse errors with 1-based note line numbers and skips outer fences and unknown blocks", () => {
    const body = [
      "# Launch hub",
      "",
      "````md",
      "```pad-stat",
      "query = #ignored-inside-outer-fence",
      "```",
      "````",
      "",
      "```pad-future",
      "query = #unknown-component",
      "```",
      "",
      "```pad-stat",
      'label = "Broken"',
      "query = #launch #blocked",
      "```",
      "",
      "```pad-view v2",
      'layout = "list"',
      "```",
    ].join("\n");

    const found = componentErrorsInBody(body);
    expect(found).toEqual([
      {
        name: "pad-stat",
        version: 1,
        line: 15,
        lineText: "query = #launch #blocked",
        start: body.indexOf("query = #launch #blocked"),
        end: body.indexOf("query = #launch #blocked") + "query = #launch #blocked".length,
        error: expect.objectContaining({ kind: "toml", line: 2, unquotedHash: true }),
      },
      {
        name: "pad-view",
        version: 2,
        line: 18,
        lineText: "```pad-view v2",
        start: body.indexOf("```pad-view v2"),
        end: body.indexOf("```pad-view v2") + "```pad-view v2".length,
        error: { kind: "missingOneOf", fields: ["query", "view"] },
      },
    ]);
    for (const entry of found)
      expect(body.slice(entry.start, entry.end).trim()).toBe(entry.lineText);
  });
});

describe("pad-view properties and highlight", () => {
  const parse = (toml: string) => parseComponentBlock("pad-view", "v2", `query = "x"\n${toml}`);
  const rules = [
    "[[highlight]]",
    'when = "due<today"',
    'tone = "danger"',
    'label = "overdue"',
    "[[highlight]]",
    'when = "due<=3d"',
    'tone = "warning"',
    'label = "due soon"',
  ].join("\n");

  test("reads the properties to show, lowercased, and the highlight rules in order", () => {
    const parsed = parse(`properties = ["Due", " amount "]\n${rules}`);
    const highlight = [
      { when: "due<today", tone: "danger", label: "overdue" },
      { when: "due<=3d", tone: "warning", label: "due soon" },
    ];
    expect(parsed).toMatchObject({
      status: "ok",
      component: { data: { properties: ["due", "amount"], highlight } },
    });
    if (parsed.status === "ok" && parsed.component.type === "pad-view")
      expect(embedOptions(parsed.component.data)).toEqual({
        properties: ["due", "amount"],
        highlight,
      });
  });

  test("refuses what is not a list of names, or a rule search can't read", () => {
    expect(parse('properties = "due"').status).toBe("error");
    expect(parse("properties = [1]").status).toBe("error");
    expect(parse('highlight = "due"').status).toBe("error");
    const rule = (extra: string) => `[[highlight]]\n${extra}`;
    expect(parse(rule('when = "nope"\ntone = "danger"\nlabel = "x"')).status).toBe("error");
    expect(parse(rule('when = "due<today"\ntone = "loud"\nlabel = "x"')).status).toBe("error");
    expect(parse(rule('when = "due<today"\ntone = "danger"')).status).toBe("error");
    const look = 'when = "due<today"\ntone = "danger"\nlabel = "x"\n';
    expect(parse(rule(`${look}style = "neon"`)).status).toBe("error");
    expect(parse(rule(`${look}icon = "rocket"`)).status).toBe("error");
  });

  test("table_columns keeps the usual order with the title first, and refuses unknown columns", () => {
    const parsed = parse('table_columns = ["Updated", "tags"]');
    expect(parsed).toMatchObject({
      status: "ok",
      component: { data: { tableColumns: ["title", "tags", "updated"] } },
    });
    if (parsed.status === "ok" && parsed.component.type === "pad-view")
      expect(embedOptions(parsed.component.data)).toEqual({
        tableColumns: ["title", "tags", "updated"],
      });
    expect(parse('table_columns = ["kind"]').status).toBe("error");
    expect(parse('table_columns = "updated"').status).toBe("error");
  });

  test("a rule may choose its style and icon", () => {
    const parsed = parse(
      '[[highlight]]\nwhen = "amount>0"\ntone = "success"\nlabel = "income"\nstyle = "text"\nicon = "check"',
    );
    expect(parsed).toMatchObject({
      status: "ok",
      component: {
        data: {
          highlight: [
            { when: "amount>0", tone: "success", label: "income", style: "text", icon: "check" },
          ],
        },
      },
    });
  });

  test("the registry documents both fields", () => {
    const view = componentsCatalog().components.find((c) => c.name === "pad-view")!;
    const names = view.fields.map((f) => f.name);
    expect(names).toContain("properties");
    expect(names).toContain("highlight");
  });
});

describe("totals in components", () => {
  const parse = (lang: string, code: string) => parseComponentBlock(lang, undefined, code);

  test("a pad-view block takes totals, a month group and a zone", () => {
    const block = parse(
      "pad-view",
      [
        'query = "#bill"',
        'layout = "table"',
        'group = "month(date)"',
        'totals = ["Spent = abs(sum(amount))", "Bills = count()"]',
        'tz = "America/Sao_Paulo"',
      ].join("\n"),
    );
    expect(block).toMatchObject({
      status: "ok",
      component: {
        type: "pad-view",
        data: {
          group: "month(date)",
          totals: ["Spent = abs(sum(amount))", "Bills = count()"],
          tz: "America/Sao_Paulo",
        },
      },
    });
  });

  test("a formula that doesn't read, or a zone that doesn't exist, says so", () => {
    const bad = parse("pad-view", 'query = "#a"\ntotals = ["Spent = sum("]');
    expect(bad).toMatchObject({ status: "error", error: { kind: "invalidField" } });
    expect(JSON.stringify(bad)).toContain("totals[0]");
    expect(parse("pad-view", 'query = "#a"\ntz = "Mars/Olympus"')).toMatchObject({
      status: "error",
    });
  });

  test("pad-total needs a query and a total, and reads month(property) as a grouping", () => {
    expect(parse("pad-total", 'total = "n = count()"')).toMatchObject({ status: "error" });
    expect(
      parse("pad-total", 'query = "#bill"\ntotal = "Spent = sum(amount)"\ngroup = "month(date)"'),
    ).toMatchObject({ status: "ok", component: { data: { group: "month:date" } } });
    expect(parse("pad-total", 'query = "#a"\ntotal = "x = nope(1)"')).toMatchObject({
      status: "error",
    });
  });

  test("pad-history traces one property of this note, or the one `from` names", () => {
    expect(parse("pad-history", 'property = "Rent"')).toMatchObject({
      status: "ok",
      component: {
        type: "pad-history",
        data: { property: "rent", from: "this", order: "desc", limit: 50 },
      },
    });
    const all = [
      'property = "rent"',
      'from = "Flat"',
      'date = "effective"',
      'since = "this-year"',
      'until = "2026-06-30"',
      'author = "schedule"',
      "limit = 9000",
      'order = "asc"',
      'tz = "Europe/Lisbon"',
      'label = "Rent over time"',
    ].join("\n");
    expect(parse("pad-history", all)).toMatchObject({
      component: {
        data: {
          from: "Flat",
          date: "effective",
          since: "this-year",
          until: "2026-06-30",
          author: "schedule",
          limit: 500,
          order: "asc",
          tz: "Europe/Lisbon",
          label: "Rent over time",
        },
      },
    });
    expect(parse("pad-history", "")).toMatchObject({
      error: { kind: "missingField", field: "property" },
    });
    for (const line of [
      'from = ""',
      'date = "a:b"',
      'since = "soon"',
      "limit = 0",
      'order = "up"',
      'tz = "Mars"',
    ])
      expect(parse("pad-history", `property = "rent"\n${line}`)).toMatchObject({
        status: "error",
      });
    const row = parse("pad-row", '[[items]]\ntype = "pad-history"\nproperty = "rent"');
    expect(row).toMatchObject({
      status: "ok",
      component: { data: { items: [{ type: "pad-history" }] } },
    });
  });

  test("pad-progress needs a label, a query, a current total and a target", () => {
    const base = 'label = "Saved"\nquery = "#savings"\ncurrent = "Saved = sum(amount)"\n';
    expect(parse("pad-progress", base + 'target = "brl 5000"')).toMatchObject({
      status: "ok",
      component: { type: "pad-progress", data: { label: "Saved", target: "brl 5000" } },
    });
    expect(parse("pad-progress", base)).toMatchObject({ status: "error" });
    expect(
      parse("pad-progress", 'query = "#a"\ncurrent = "n = count()"\ntarget = "5"'),
    ).toMatchObject({ status: "error" });
    expect(parse("pad-progress", base + 'target = "nope(1)"')).toMatchObject({ status: "error" });
    expect(
      parse("pad-progress", base.replace("sum(amount)", "nope(1)") + 'target = "5"'),
    ).toMatchObject({ status: "error" });
  });

  test("progressLines asks for the current value, the target and their percentage", () => {
    expect(
      progressLines({
        current: "Saved = sum(amount)",
        target: 'total("#goal", sum(amount))',
      }),
    ).toEqual([
      "current = sum(amount)",
      'target = total("#goal", sum(amount))',
      'percent = percent(sum(amount), total("#goal", sum(amount)))',
    ]);
  });

  test("a block nests a pad-progress in a row", () => {
    const row = parse(
      "pad-row",
      [
        "[[items]]",
        'type = "pad-progress"',
        'label = "a"',
        'query = "#a"',
        'current = "n = count()"',
        'target = "5"',
      ].join("\n"),
    );
    expect(row).toMatchObject({ status: "ok" });
  });

  test("a block nests a pad-total in a row", () => {
    const row = parse(
      "pad-row",
      ["[[items]]", 'type = "pad-total"', 'query = "#a"', 'total = "n = count()"'].join("\n"),
    );
    expect(row).toMatchObject({ status: "ok" });
  });
});

describe("pad-form", () => {
  const block = (extra: string) =>
    parseComponentBlock("pad-form", undefined, `[[field]]\nname = "what"\ntype = "text"\n${extra}`);

  test("reads fields, defaults and the rest", () => {
    const parsed = parseComponentBlock(
      "pad-form",
      undefined,
      'tags = ["#Bill"]\ntitle = "what"\n[[field]]\nname = "what"\ntype = "text"\n[[field]]\nname = "kind"\ntype = "choice"\nchoices = ["a", "b"]',
    );
    expect(parsed).toMatchObject({
      status: "ok",
      component: {
        type: "pad-form",
        data: { into: "this", tags: ["bill"], title: "what", fields: [{ label: "what" }, {}] },
      },
    });
  });

  test("says what is wrong", () => {
    const invalid = (code: string) => {
      const parsed = parseComponentBlock("pad-form", undefined, code);
      return parsed.status === "error" && parsed.error.kind === "invalidField"
        ? parsed.error.field
        : parsed;
    };
    expect(parseComponentBlock("pad-form", undefined, 'into = "this"')).toMatchObject({
      status: "error",
      error: { kind: "missingField", field: "field" },
    });
    expect(invalid('[[field]]\nname = "Bad Name"\ntype = "text"')).toBe("field[0].name");
    expect(invalid('[[field]]\nname = "a"\ntype = "color"')).toBe("field[0].type");
    expect(invalid('[[field]]\nname = "a"\ntype = "choice"')).toBe("field[0].choices");
    expect(invalid('[[field]]\nname = "a"\ntype = "text"\ndefault = "today"')).toBe(
      "field[0].default",
    );
    expect(invalid('title = "n"\n[[field]]\nname = "n"\ntype = "number"')).toBe("title");
    expect(
      invalid('[[field]]\nname = "a"\ntype = "text"\n[[field]]\nname = "a"\ntype = "text"'),
    ).toBe("field[1].name");
    expect(block("").status).toBe("ok");
  });
});

describe("pad-input and formula highlights", () => {
  const parse = (lang: string, code: string) => parseComponentBlock(lang, undefined, code);

  test("pad-input reads a typed value, and says what is wrong with one", () => {
    const ok = parse(
      "pad-input",
      'name = "usd_brl"\nlabel = "USD → BRL"\nkind = "number"\nvalue = 5.4',
    );
    expect(ok).toEqual({
      status: "ok",
      component: {
        type: "pad-input",
        version: 1,
        data: { name: "usd_brl", label: "USD → BRL", type: "number", value: "5.4" },
      },
    });
    expect(parse("pad-input", 'name = "x"\nkind = "number"\nvalue = "abc"').status).toBe("error");
    expect(parse("pad-input", 'name = "x"').status).toBe("error");
  });

  test("a highlight rule may be a formula, naming the value it colours", () => {
    const rule = (extra: string) =>
      parse(
        "pad-view",
        `query = "x"\n[[highlight]]\nwhen = "= amount_brl > alert"\n${extra}tone = "danger"\nlabel = "Over"`,
      );
    const ok = rule('on = "amount_brl"\n');
    expect(ok.status).toBe("ok");
    expect(rule("").status).toBe("error");
    expect(
      parse(
        "pad-view",
        'query = "x"\n[[highlight]]\nwhen = "= 1 +"\non = "a"\ntone = "danger"\nlabel = "x"',
      ).status,
    ).toBe("error");
  });
});

describe("pad-chart", () => {
  const chart = (...lines: string[]) =>
    parseComponentBlock("pad-chart", undefined, lines.join("\n"));
  const totals = ['query = "#spent"', 'total = "Spent = sum(amount)"', 'group = "category:"'];

  test("draws the groups of a total, as bars unless it says", () => {
    expect(chart(...totals)).toMatchObject({
      status: "ok",
      component: {
        type: "pad-chart",
        data: {
          source: "totals",
          kind: "bar",
          query: "#spent",
          total: "Spent = sum(amount)",
          group: "category:",
        },
      },
    });
    expect(chart(...totals, 'kind = "line"')).toMatchObject({
      component: { data: { kind: "line" } },
    });
  });

  test("or a property's history, as a line of this note unless it says", () => {
    expect(chart('property = "Rent"')).toMatchObject({
      status: "ok",
      component: { data: { source: "history", kind: "line", property: "rent", from: "this" } },
    });
    expect(
      chart(
        'property = "rent"',
        'from = "Flat"',
        'date = "due"',
        'since = "this-year"',
        'until = "2026-12-31"',
        'tz = "America/Sao_Paulo"',
        'label = "Rent"',
        'kind = "bar"',
      ),
    ).toMatchObject({
      status: "ok",
      component: { data: { from: "Flat", date: "due", since: "this-year", kind: "bar" } },
    });
  });

  test("ignores what only `pad-history` reads", () => {
    expect(chart('property = "rent"', "limit = 0", 'order = "up"', "author = 5")).toMatchObject({
      status: "ok",
      component: { data: { source: "history", property: "rent" } },
    });
  });

  test("takes one source, whole and valid", () => {
    for (const key of ['query = "#a"', 'total = "count()"', 'group = "category:"'])
      expect(chart('property = "rent"', key)).toMatchObject({
        status: "error",
        error: { kind: "invalidField", field: "property" },
      });
    for (const key of ['from = "Flat"', 'date = "due"', 'since = "today"', 'until = "today"'])
      expect(chart(...totals, key)).toMatchObject({
        status: "error",
        error: { kind: "invalidField" },
      });
    expect(chart()).toMatchObject({
      error: { kind: "missingOneOf", fields: ["query", "property"] },
    });
    expect(chart(totals[0]!, totals[1]!)).toMatchObject({
      error: { kind: "missingField", field: "group" },
    });
    expect(chart(...totals, 'kind = "pie"')).toMatchObject({ error: { field: "kind" } });
    expect(chart(totals[0]!, totals[1]!, 'group = "nope"')).toMatchObject({
      error: { field: "group" },
    });
  });

  test("goes in a row", () => {
    expect(
      parseComponentBlock("pad-row", undefined, '[[items]]\ntype = "pad-chart"\nproperty = "a"'),
    ).toMatchObject({ component: { data: { items: [{ type: "pad-chart" }] } } });
  });
});

test("every key a component's block is read by is a field its documentation has", () => {
  const source = readFileSync(join(ROOT, "src/shared/components.ts"), "utf8");
  const read = new Set([...source.matchAll(/\btable\["(\w+)"\]/g)].map((m) => m[1]!));
  // What a field's own description covers: a row item's `type`, and the parts of a `[[field]]`.
  const documented = new Set(COMPONENT_DOCS.flatMap((doc) => doc.fields.map((f) => f.name)));
  expect(read.size).toBeGreaterThan(20);
  expect([...read].filter((key) => !documented.has(key))).toEqual([]);
});
