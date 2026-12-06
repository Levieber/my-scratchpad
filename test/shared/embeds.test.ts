import { describe, expect, test } from "bun:test";

import { EMBED_LIMITS, embedOptions, embedVersion, readEmbed } from "@/shared/embeds";

describe("readEmbed", () => {
  test("reads a search or a saved view, with a layout and a limit", () => {
    expect(readEmbed("query: #todo kind:note\nlayout: grid\nlimit: 5")).toEqual({
      query: "#todo kind:note",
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
    // No by: it merges into whatever the view groups by (shared/layouts.ts mergeViewOptions).
    expect(embedOptions({ none: "hide" })).toEqual({ groupBy: { hideNone: true } });
    expect(embedOptions({ none: "show" })).toEqual({ groupBy: { hideNone: null } });
    // A group: it can't show is left out, so none: still changes the view's grouping.
    expect(embedOptions({ group: "tags", none: "hide" })).toEqual({ groupBy: { hideNone: true } });
    // The checklist has no column for notes in none of the others.
    expect(embedOptions({ group: "checklist", none: "hide" })).toEqual({
      groupBy: { by: "checklist" },
    });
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

  test("nothing it can show is no option: tags without columns, columns without a group", () => {
    expect(embedOptions({ group: "tags" })).toEqual({});
    expect(embedOptions({ columns: ["todo"] })).toEqual({});
    expect(embedOptions({})).toEqual({});
  });
});
