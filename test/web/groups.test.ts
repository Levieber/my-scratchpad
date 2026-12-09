import { describe, expect, test } from "bun:test";

import type { GroupBy } from "@/shared/layouts";
import type { Note } from "@/web/lib/api";
import { columnsOf } from "@/web/lib/board";
import {
  draftOf,
  groupSearch,
  groupsOf,
  lanesOf,
  latestOf,
  overLimit,
  readGroupRules,
  readRowsBy,
  rulesFor,
  rulesFromDraft,
  spaceChoices,
} from "@/web/lib/groups";

const note = (id: string, tags: string[], over: Partial<Note> = {}): Note => ({
  id,
  title: id,
  body: "",
  tags,
  author: "human",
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
    expect(overLimit(doing!, { limit: 2 })).toBe(true);
    expect(overLimit(doing!, { limit: 3 })).toBe(false);
    expect(overLimit(doing!, {})).toBe(false);
  });

  test("the latest N are the most recently changed, and the rest are counted", () => {
    const at = (day: number) => ({ updated_at: `2026-01-0${day}T00:00:00.000Z` });
    const [, , done] = columnsOf(
      [
        note("old", ["status:done"], at(1)),
        note("new", ["status:done"], at(3)),
        note("mid", ["status:done"], at(2)),
      ],
      status,
    );
    expect(latestOf(done!, { latest: 2 })).toEqual({
      notes: [expect.objectContaining({ id: "new" }), expect.objectContaining({ id: "mid" })],
      more: 1,
    });
    expect(latestOf(done!, {}).more).toBe(0);
    expect(latestOf(done!, { latest: 5 }).notes.map((n) => n.id)).toEqual(["old", "new", "mid"]);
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
