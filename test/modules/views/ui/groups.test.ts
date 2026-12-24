import { describe, expect, test } from "bun:test";

import type { Note } from "@/app/ui/helpers/api";
import { type GroupBy, type GroupRules, mergeViewOptions } from "@/modules/views/domain/layouts";
import { columnsOf } from "@/modules/views/ui/helpers/board";
import {
  draftOf,
  groupOf,
  groupSearch,
  groupsOf,
  inGroupOrder,
  lanesOf,
  latestOf,
  overLimit,
  readGroupRules,
  readRowsBy,
  rulesFor,
  rulesFromDraft,
  rulesPatch,
  spaceChoices,
} from "@/modules/views/ui/helpers/groups";

const note = (id: string, tags: string[], over: Partial<Note> = {}): Note => ({
  id,
  title: id,
  body: "",
  tags,
  author: "human",
  client: null,
  caller: null,
  model: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  parent_id: null,
  space_id: null,
  progress: { done: 0, total: 0 },
  subpages: 0,
  ...over,
});

const status: GroupBy = { by: "prefix", prefix: "status:", columns: ["todo", "doing", "done"] };

describe("a group's rules", () => {
  test("read by group, forgetting what this app can't use", () => {
    expect(
      readGroupRules({
        doing: { limit: 2 },
        Done: { latest: 10, limit: 0 },
        odd: { limit: "2" },
        none: "x",
      }),
    ).toEqual({ doing: { limit: 2 }, done: { latest: 10 } });
    expect(readGroupRules("nope")).toEqual({});
    expect(readRowsBy("space")).toBe("space");
    expect(readRowsBy("author")).toBeNull();
  });

  test("a group over its limit says so; at it, it doesn't", () => {
    const [, doing] = columnsOf(
      [note("a", ["status:doing"]), note("b", ["status:doing"]), note("c", ["status:doing"])],
      status,
    );
    expect(rulesFor({ doing: { limit: 2 } }, doing!)).toEqual({ limit: 2 });
    const over = (rules: GroupRules) => overLimit(groupOf(doing!, { doing: rules }));
    expect(over({ limit: 2 })).toBe(1);
    expect(over({ limit: 3 })).toBe(0);
    expect(over({})).toBe(0);
  });

  test("the latest N are the most recently changed, in the group's own order", () => {
    const at = (day: number) => ({ updated_at: `2026-01-0${day}T00:00:00.000Z` });
    const [, , done] = columnsOf(
      [
        note("mid", ["status:done"], at(2)),
        note("old", ["status:done"], at(1)),
        note("new", ["status:done"], at(3)),
      ],
      status,
    );
    const shown = (rules: GroupRules) => latestOf(done!, rules).map((n) => n.id);
    expect(shown({ latest: 2 })).toEqual(["mid", "new"]);
    expect(shown({})).toEqual(["mid", "old", "new"]);
    expect(shown({ latest: 5 })).toEqual(["mid", "old", "new"]);
    const group = groupOf(done!, { done: { latest: 2 } });
    expect([group.shown.length, group.notes.length]).toEqual([2, 3]);
  });
});

describe("a group's own search", () => {
  const [todo, , , none] = columnsOf([note("x", [])], status);

  test("narrows the search to the group's tag, or to none of the groups", () => {
    expect(groupSearch("#status:*", status, todo!)).toBe("#status:* #status:todo");
    expect(groupSearch("#work", status, none!)).toBe("#work -#status:*");
    const tags: GroupBy = { by: "tags", tags: ["urgent", "later"] };
    const [, , rest] = columnsOf([], tags);
    expect(groupSearch("", tags, rest!)).toBe("-#urgent -#later");
  });

  test("the checklist's groups come from checkboxes, which no search names", () => {
    const [noTasks] = columnsOf([], { by: "checklist" });
    expect(groupSearch("#work", { by: "checklist" }, noTasks!)).toBeNull();
  });
});

describe("Spaces", () => {
  const names = new Map([
    ["s-home", "Home"],
    ["s-launch", "Launch"],
  ]);
  const notes = [
    note("a", [], { space_id: "s-launch" }),
    note("b", [], { space_id: "s-home" }),
    note("c", []),
    note("d", [], { space_id: "s-launch" }),
  ];

  test("lanes by Space, by name, then the notes in none", () => {
    expect(
      lanesOf(notes, names).map((l) => [l.key, l.label, l.notes.map((n) => n.id).join("")]),
    ).toEqual([
      ["s-home", "Home", "b"],
      ["s-launch", "Launch", "ad"],
      ["none", "No space", "c"],
    ]);
  });

  test("the track offers each Space the search holds, and only when there are two to choose", () => {
    expect(spaceChoices(notes, names, null)).toEqual({
      spaces: [
        { id: "s-home", label: "Home" },
        { id: "s-launch", label: "Launch" },
      ],
      none: true,
    });
    expect(spaceChoices([note("a", [], { space_id: "s-home" })], names, null)).toBeNull();
    expect(spaceChoices([note("c", [])], names, null)).toBeNull();
  });

  test("without a search, every Space is a choice, whichever of its notes have loaded", () => {
    const loaded = [note("a", [], { space_id: "s-home" })];
    expect(spaceChoices(loaded, names, null, true)?.spaces.map((s) => s.label)).toEqual([
      "Home",
      "Launch",
    ]);
    expect(spaceChoices([], new Map(), null, true)).toBeNull();
  });

  test("the Space chosen stays a choice, even once the search holds none of it", () => {
    expect(spaceChoices([note("c", [])], names, "s-home")).toEqual({
      spaces: [{ id: "s-home", label: "Home" }],
      none: true,
    });
    expect(spaceChoices([], new Map(), "s-gone")?.spaces).toEqual([
      { id: "s-gone", label: "A Space" },
    ]);
  });
});

describe("the Columns picker's rules", () => {
  test("lists the groups a grouping declares, but the one for notes in none", () => {
    expect(groupsOf(status)).toEqual([
      { key: "todo", label: "Todo" },
      { key: "doing", label: "Doing" },
      { key: "done", label: "Done" },
    ]);
    expect(groupsOf({ by: "checklist" }).map((g) => g.key)).toEqual([
      "none",
      "todo",
      "doing",
      "done",
    ]);
  });

  test("keeps what was typed as whole counts, and forgets a group left empty", () => {
    expect(
      rulesFromDraft({
        doing: { limit: "2", latest: "" },
        done: { limit: "", latest: " 10 " },
        todo: { limit: "0", latest: "x" },
        later: { limit: "", latest: "" },
      }),
    ).toEqual({ doing: { limit: 2 }, done: { latest: 10 } });
    expect(draftOf({ doing: { limit: 2 } })).toEqual({ doing: { limit: "2", latest: "" } });
  });
});

describe("rulesPatch", () => {
  test("takes away, as null, a group or a rule the picker cleared, since the server merges", () => {
    const before = { doing: { limit: 2, latest: 5 }, done: { latest: 10 } };
    const patch = rulesPatch(before, { doing: { limit: 2 } });
    expect(patch).toEqual({ done: null, doing: { limit: 2, latest: null } });
    expect(mergeViewOptions({ groups: before }, { groups: patch })).toEqual({
      groups: { doing: { limit: 2 } },
    });
    expect(readGroupRules(patch)).toEqual({ doing: { limit: 2 } });
  });

  test("is null when no rule is left", () => {
    expect(rulesPatch({ doing: { limit: 2 } }, {})).toBeNull();
  });
});

describe("the order inside a group", () => {
  const at = (day: number) => `2026-01-0${day}T00:00:00.000Z`;
  const notes = [
    note("b-old", [], { updated_at: at(1) }),
    note("a-pinned", [], { updated_at: at(2) }),
    note("c-new", [], { updated_at: at(3) }),
  ];
  const ids = (sort: unknown, pinned: string[]) =>
    inGroupOrder(notes, sort, new Set(pinned)).map((n) => n.id);

  test("without a sort: pinned first, then the latest change", () => {
    expect(ids(undefined, ["a-pinned"])).toEqual(["a-pinned", "c-new", "b-old"]);
    expect(ids(undefined, [])).toEqual(["c-new", "a-pinned", "b-old"]);
  });

  test("the view's sort comes first, and ties fall back to pinned, then the latest", () => {
    expect(ids({ by: "title" }, [])).toEqual(["a-pinned", "b-old", "c-new"]);
    expect(ids({ by: "title", desc: true }, [])).toEqual(["c-new", "b-old", "a-pinned"]);
    expect(ids({ by: "author" }, ["b-old"])).toEqual(["b-old", "c-new", "a-pinned"]);
  });

  test("a property sorts too, and notes without it come last", () => {
    const tagged = [
      note("two", ["n:2"], { updated_at: at(1) }),
      note("none", [], { updated_at: at(3) }),
      note("ten", ["n:10"], { updated_at: at(2) }),
    ];
    const by = (sort: unknown) => inGroupOrder(tagged, sort, new Set()).map((n) => n.id);
    expect(by({ by: "n" })).toEqual(["two", "ten", "none"]);
    expect(by({ by: "n", desc: true })).toEqual(["ten", "two", "none"]);
  });

  test("a sort this app can't read is no sort", () => {
    expect(ids({ by: "a:b" }, [])).toEqual(["c-new", "a-pinned", "b-old"]);
  });
});
