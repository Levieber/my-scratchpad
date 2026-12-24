import { describe, expect, test } from "bun:test";

import {
  EMBED_LIMITS,
  embedKey,
  embedOptions,
  embedVersion,
  readEmbed,
} from "@/modules/blocks/domain/embeds";

describe("readEmbed", () => {
  test("reads a search or a saved view, with a layout and a limit", () => {
    expect(readEmbed("query: #todo -#reference\nlayout: grid\nlimit: 5")).toEqual({
      query: "#todo -#reference",
      layout: "grid",
      limit: 5,
    });
    expect(readEmbed("  View :  Weekly review  ")).toEqual({
      view: "Weekly review",
      limit: EMBED_LIMITS.default,
    });
  });

  test("keys it doesn't know are left out; a limit is a positive whole number, capped", () => {
    expect(readEmbed("query: x\nwidth: 3\nlimit: 0")).toEqual({ query: "x", limit: 10 });
    expect(readEmbed("query: x\nlimit: 500")?.limit).toBe(EMBED_LIMITS.most);
  });

  test("nothing to show, or a version it doesn't know, is no embed", () => {
    expect(readEmbed("layout: grid")).toBeNull();
    expect(readEmbed("query: x", "v2")).toBeNull();
    expect(readEmbed("query: x", "beta")).toBeNull();
    expect(readEmbed("query: x", "v1")).toEqual({ query: "x", limit: 10 });
  });

  test("the version is on the fence: none is 1", () => {
    expect([embedVersion(undefined), embedVersion(" "), embedVersion("v3")]).toEqual([1, 1, 3]);
    expect(embedVersion("3")).toBeNaN();
  });

  test("reads how a board groups: group: and its columns:, comma separated, tags without #", () => {
    expect(readEmbed("query: x\ngroup: Status:\ncolumns: todo, #Doing ,, done")).toEqual({
      query: "x",
      limit: 10,
      group: "status:",
      columns: ["todo", "doing", "done"],
    });
    expect(readEmbed("query: x\ngroup:\ncolumns:")).toEqual({ query: "x", limit: 10 });
  });

  test("reads none: (hide or show) and sort: (a column, then desc), ignoring what it can't use", () => {
    expect(readEmbed("query: x\nnone: Hide\nsort: Title DESC")).toEqual({
      query: "x",
      limit: 10,
      none: "hide",
      sort: { by: "title", desc: true },
    });
    expect(readEmbed("query: x\nnone: show\nsort: updated")).toEqual({
      query: "x",
      limit: 10,
      none: "show",
      sort: { by: "updated", desc: false },
    });
    expect(readEmbed("query: x\nnone: maybe\nsort: colour")).toEqual({ query: "x", limit: 10 });
  });

  test("reads rows: (space or none), and each group's limit= and latest=, beside the block's limit", () => {
    expect(
      readEmbed("query: x\nrows: Space\nlimit: 20, Doing=2, #review = 3\nlatest: done=10"),
    ).toEqual({
      query: "x",
      limit: 20,
      rows: "space",
      groups: { doing: { limit: 2 }, review: { limit: 3 }, done: { latest: 10 } },
    });
    expect(readEmbed("query: x\nrows: none\nlimit: doing=2\nlatest: doing=5")).toEqual({
      query: "x",
      limit: 10,
      rows: "none",
      groups: { doing: { limit: 2, latest: 5 } },
    });
    // A count that isn't a positive whole number, a part without one, a rows: it can't show.
    expect(
      readEmbed("query: x\nrows: author\nlimit: doing=0, x=1.5, =3, todo\nlatest: done=many"),
    ).toEqual({ query: "x", limit: 10 });
  });
});

describe("embedOptions", () => {
  test("a block's group: and columns: as the board's groupBy, over its view's", () => {
    expect(embedOptions({ group: "checklist" })).toEqual({ groupBy: { by: "checklist" } });
    expect(embedOptions({ group: "tags", columns: ["urgent", "later"] })).toEqual({
      groupBy: { by: "tags", tags: ["urgent", "later"] },
    });
    // A prefix gets its separator when it has none, so `status` is the status: tags.
    expect(embedOptions({ group: "status", columns: ["todo"] })).toEqual({
      groupBy: { by: "prefix", prefix: "status:", columns: ["todo"] },
    });
    expect(embedOptions({ group: "area/" })).toEqual({
      groupBy: { by: "prefix", prefix: "area/" },
    });
  });

  test("none: as the grouping's hideNone: with group:, part of it; without, a patch over the view's", () => {
    expect(embedOptions({ group: "status", none: "hide" })).toEqual({
      groupBy: { by: "prefix", prefix: "status:", hideNone: true },
    });
    expect(embedOptions({ group: "tags", columns: ["a"], none: "show" })).toEqual({
      groupBy: { by: "tags", tags: ["a"] },
    });
    // No by: it merges into whatever the view groups by (views/domain/layouts.ts mergeViewOptions).
    expect(embedOptions({ none: "hide" })).toEqual({ groupBy: { hideNone: true } });
    expect(embedOptions({ none: "show" })).toEqual({ groupBy: { hideNone: null } });
    // A group: it can't show is left out, so none: still changes the view's grouping.
    expect(embedOptions({ group: "tags", none: "hide" })).toEqual({ groupBy: { hideNone: true } });
    // The checklist has no column for notes in none of the others.
    expect(embedOptions({ group: "checklist", none: "hide" })).toEqual({
      groupBy: { by: "checklist" },
    });
  });

  test("blocks with another sort don't share notes, so not a key", () => {
    const base = { query: "x", limit: 10 };
    expect(embedKey({ ...base, sort: { by: "due", desc: false } })).not.toBe(embedKey(base));
    expect(embedKey({ ...base, sort: { by: "due", desc: false } })).not.toBe(
      embedKey({ ...base, sort: { by: "due", desc: true } }),
    );
    // A block without one keeps the key it always had.
    expect(embedKey(base)).toBe(JSON.stringify([null, "x", 10]));
  });

  test("sort: as the table's sort, over its view's", () => {
    expect(embedOptions({ sort: { by: "title", desc: true } })).toEqual({
      sort: { by: "title", desc: true },
    });
    // desc: false, so an ascending sort: doesn't keep the desc of a view sorted backwards.
    expect(embedOptions({ sort: { by: "updated", desc: false } })).toEqual({
      sort: { by: "updated", desc: false },
    });
  });

  test("rows: as rowsBy, none taking the view's away; groups as given, merging over the view's", () => {
    expect(embedOptions({ rows: "space" })).toEqual({ rowsBy: "space" });
    expect(embedOptions({ rows: "none" })).toEqual({ rowsBy: null });
    const groups = { doing: { limit: 2 }, done: { latest: 10 } };
    expect(embedOptions({ groups })).toEqual({ groups });
  });

  test("nothing it can show is no option: tags without columns, columns without a group", () => {
    expect(embedOptions({ group: "tags" })).toEqual({});
    expect(embedOptions({ columns: ["todo"] })).toEqual({});
    expect(embedOptions({})).toEqual({});
  });
});

describe("properties and highlight", () => {
  const rule = { when: "due<today", tone: "danger", label: "overdue" } as const;

  test("embedOptions sets the view's properties and highlight rules", () => {
    expect(embedOptions({ properties: ["date", "amount"], highlight: [rule] })).toEqual({
      properties: ["date", "amount"],
      highlight: [rule],
    });
    // An empty list takes the view's away.
    expect(embedOptions({ highlight: [] })).toEqual({ highlight: [] });
    expect(embedOptions({ properties: [] })).toEqual({ properties: [] });
    expect(embedOptions({ tableColumns: ["title", "updated"] })).toEqual({
      tableColumns: ["title", "updated"],
    });
  });
});
