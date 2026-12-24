import { describe, expect, test } from "bun:test";

import type { ActivityEntry } from "@/modules/activity/domain/activity";
import {
  agentsIn,
  keptSessions,
  revertSummary,
  targetsIn,
  touched,
} from "@/modules/activity/ui/helpers/agents";

const START = Date.parse("2026-12-01T10:00:00.000Z");
let id = 0;
const entry = (minutes: number, more: Partial<ActivityEntry> = {}): ActivityEntry => ({
  id: ++id,
  created_at: new Date(START + minutes * 60_000).toISOString(),
  author: "ann",
  client: null,
  caller: null,
  model: null,
  action: "note.edit",
  target: "plan",
  title: "Plan",
  detail: null,
  reviewed_at: null,
  ...more,
});
const ALL = { agent: "", target: "", reviewed: false };
const DONE = { reviewed_at: "2026-12-02T10:00:00.000Z" };

describe("keptSessions", () => {
  test("an author's filter keeps what it wrote under its earlier names", () => {
    const entries = ["claude", "claude-code", "codex"].map((author, i) => entry(i, { author }));
    const kept = keptSessions(entries, { ...ALL, agent: "claude" });
    expect(kept.map((s) => s.author).toSorted()).toEqual(["claude", "claude-code"]);
  });

  test("an author written with capitals is kept by its own filter", () => {
    const entries = [entry(0, { author: "MyAgent" }), entry(1)];
    const kept = keptSessions(entries, { ...ALL, agent: "MyAgent" });
    expect(kept.map((s) => s.author)).toEqual(["MyAgent"]);
  });

  test("keeps a session while anything in it is unreviewed, and all when asked", () => {
    const half = [entry(0, DONE), entry(1)];
    const whole = [entry(100, DONE)];
    expect(keptSessions([...half, ...whole], ALL).map((s) => s.entries.length)).toEqual([2]);
    expect(keptSessions([...half, ...whole], { ...ALL, reviewed: true })).toHaveLength(2);
  });

  test("a note's changes far apart in one session stay in it", () => {
    const entries = [entry(0), entry(25, { target: "other" }), entry(50)];
    const [kept, ...rest] = keptSessions(entries, { ...ALL, target: "plan" });
    expect([kept!.entries.map((e) => e.target), rest]).toEqual([["plan", "plan"], []]);
  });

  test("one agent's alone, and never the person's or the server's", () => {
    const entries = [entry(0), entry(1, { author: "ben" }), entry(2, { author: "human" })];
    entries.push(entry(3, { author: "system" }));
    expect(keptSessions(entries, ALL).map((s) => s.author)).toEqual(["ben", "ann"]);
    expect(keptSessions(entries, { ...ALL, agent: "ann" }).map((s) => s.author)).toEqual(["ann"]);
  });
});

test("the filters' choices: agents by name with the one chosen, what they changed by its name", () => {
  const entries = [
    entry(3, { author: "ben", target: "v", title: "Tasks", action: "view.update" }),
    entry(2),
    entry(1, { target: "blank", title: "" }),
    entry(0, { target: "gone", title: null }),
  ];
  expect(agentsIn(entries, "zed")).toEqual(["ann", "ben", "zed"]);
  expect(targetsIn(entries)).toEqual([
    { id: "v", label: "Tasks (view)" },
    { id: "plan", label: "Plan" },
    { id: "blank", label: "Untitled" },
  ]);
});

test("touched names a few things, and counts the rest", () => {
  const of = (...titles: (string | null)[]) =>
    touched({
      author: "ann",
      client: null,
      caller: null,
      model: null,
      started_at: "",
      ended_at: "",
      entries: titles.map((title, i) => entry(i, { target: `t${i}`, title })),
    });
  expect(of("A")).toBe("A");
  expect(of("A", "B", "C", "D")).toBe("A, B, C and D");
  expect(of("A", "B", "C", "D", "E")).toBe("A, B, C and 2 more");
  expect(of("A", null)).toBe("A and 1 more");
  expect(of(null)).toBe("1 thing deleted for good since");
});

test("revertSummary says what was undone and what wasn't", () => {
  expect(revertSummary(1, 0)).toBe("1 change reverted.");
  expect(revertSummary(0, 2)).toBe("2 changes were left untouched, to undo by hand.");
});
