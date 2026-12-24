// The activity log's sessions and words (activity/domain/activity.ts), which `pad`, MCP and the PWA share.
import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import {
  ACTIVITY_ACTIONS,
  type ActivityEntry,
  changeName,
  changeNames,
  fieldsOf,
  inWholeSessions,
  isAgent,
  SESSION_GAP_MS,
  sessionsOf,
} from "@/modules/activity/domain/activity";

const START = Date.parse("2026-12-01T10:00:00.000Z");

/** An entry `minutes` after the start, by `author`. */
const entry = (id: number, author: string, minutes: number, more = {}): ActivityEntry => ({
  id,
  created_at: new Date(START + minutes * 60_000).toISOString(),
  author,
  action: "note.edit",
  target: "note-0001",
  title: "Plan",
  detail: null,
  reviewed_at: null,
  client: null,
  caller: null,
  model: null,
  ...more,
});

const ids = (entries: ActivityEntry[]) =>
  sessionsOf(entries).map((s) => s.entries.map((e) => e.id));

describe("sessionsOf", () => {
  test("one agent's changes with no gap over 30 minutes are a session, newest first", () => {
    const entries = [entry(1, "claude", 0), entry(2, "claude", 30), entry(3, "claude", 61)];
    expect(ids(entries)).toEqual([[3], [2, 1]]);
    expect(sessionsOf(entries)[1]).toMatchObject({
      author: "claude",
      started_at: entries[0]!.created_at,
      ended_at: entries[1]!.created_at,
    });
  });

  test("two agents at once are two sessions, whatever order their changes come in", () => {
    const entries = [entry(2, "codex", 5), entry(1, "claude", 0), entry(3, "claude", 10)];
    expect(ids(entries)).toEqual([[3, 1], [2]]);
  });

  test("one agent's changes from two clients, callers or models are apart, each saying which", () => {
    const entries = [
      entry(1, "claude", 0, { client: "mcp", caller: "claude-code" }),
      entry(2, "claude", 1, { client: "pad", caller: "claude-code" }),
      entry(3, "claude", 2, { client: "mcp", caller: "claude-ai" }),
      entry(4, "claude", 3, { client: "mcp", caller: "claude-code" }),
      entry(5, "claude", 4),
      entry(6, "claude", 5, { client: "mcp", caller: "claude-code", model: "claude-opus-5-5" }),
    ];
    expect(ids(entries)).toEqual([[6], [5], [4, 1], [3], [2]]);
    expect(sessionsOf(entries).map((s) => [s.client, s.caller, s.model].filter(Boolean))).toEqual([
      ["mcp", "claude-code", "claude-opus-5-5"],
      [],
      ["mcp", "claude-code"],
      ["mcp", "claude-ai"],
      ["pad", "claude-code"],
    ]);
  });

  test("a change read twice (a page that moved under the reader) counts once", () => {
    expect(ids([entry(1, "claude", 0), entry(1, "claude", 0)])).toEqual([[1]]);
  });

  test("nothing is no session", () => expect(sessionsOf([])).toEqual([]));
});

describe("inWholeSessions", () => {
  test("leaves out what may go on past the last entry read", () => {
    const read = [entry(4, "codex", 90), entry(3, "claude", 70), entry(2, "codex", 40)];
    expect(inWholeSessions([...read, entry(1, "claude", 30)]).map((e) => e.id)).toEqual([4, 3]);
    expect(inWholeSessions([])).toEqual([]);
  });
});

law("whole sessions", {
  statement:
    "Wherever a log is cut, the sessions kept of what was read are the whole log's, each with all of its changes.",
  authority: "Reverting a session undoes all of it",
  limits:
    "Doesn't say how many are kept: a log that is one session has none until all of it is read.",
  inputs: fc.tuple(
    fc.array(fc.tuple(fc.constantFrom("claude", "codex"), fc.integer({ min: 0, max: 900 })), {
      maxLength: 40,
    }),
    fc.nat(40),
  ),
  check: ([changes, read]: [[string, number][], number]) => {
    const all = changes
      .map(([author, minutes], i) => entry(i + 1, author, minutes))
      .toSorted((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
    const whole = sessionsOf(all);
    for (const s of sessionsOf(inWholeSessions(all.slice(0, read))))
      expect(whole).toContainEqual(s);
  },
});

law("sessions", {
  statement:
    "Every change is in one session, newest first; a session is one author's with no gap over 30 minutes, and two of one author's are further apart than that.",
  authority: "src/modules/activity/domain/activity.ts sessionsOf",
  limits: "Doesn't say how a session is shown, nor what a page of the log cut off.",
  inputs: fc.array(
    fc.tuple(fc.constantFrom("claude", "codex", "human"), fc.integer({ min: 0, max: 400 })),
    { maxLength: 40 },
  ),
  check: (changes: [string, number][]) => {
    const entries = changes.map(([author, minutes], i) => entry(i + 1, author, minutes));
    const sessions = sessionsOf(entries);
    const at = (e: ActivityEntry) => Date.parse(e.created_at);
    expect(sessions.flatMap((s) => s.entries.map((e) => e.id)).toSorted((a, b) => a - b)).toEqual(
      entries.map((e) => e.id),
    );
    for (const s of sessions) {
      expect(new Set(s.entries.map((e) => e.author))).toEqual(new Set([s.author]));
      for (const [i, e] of s.entries.entries()) {
        const older = s.entries[i + 1];
        if (older) expect(at(e) - at(older)).toBeWithin(0, SESSION_GAP_MS + 1);
      }
      expect([s.ended_at, s.started_at]).toEqual([
        s.entries[0]!.created_at,
        s.entries.at(-1)!.created_at,
      ]);
    }
    expect(sessions.map((s) => s.ended_at)).toEqual(
      sessions.map((s) => s.ended_at).toSorted((a, b) => b.localeCompare(a)),
    );
    for (const author of ["claude", "codex", "human"]) {
      const own = sessions.filter((s) => s.author === author);
      for (const [i, s] of own.entries()) {
        const older = own[i + 1];
        if (older)
          expect(Date.parse(s.started_at) - Date.parse(older.ended_at)).toBeGreaterThan(
            SESSION_GAP_MS,
          );
      }
    }
  },
});

describe("a change's words", () => {
  test("every action has a name of its own that carries its note's or view's", () => {
    const names = ACTIVITY_ACTIONS.map((action) => changeName(entry(1, "claude", 0, { action })));
    expect(new Set(names).size).toBe(ACTIVITY_ACTIONS.length);
    for (const name of names) expect(name).toContain('"Plan"');
  });

  test("an edit that only moved the note says so, and one whose note is gone names none", () => {
    expect(changeName(entry(1, "claude", 0, { detail: { previous_parent_id: null } }))).toBe(
      'Moved "Plan"',
    );
    expect(changeName(entry(1, "claude", 0, { title: null, action: "note.purge" }))).toBe(
      "Deleted a note for good",
    );
  });

  test("changes named alike are told apart", () => {
    const entries = [
      entry(3, "claude", 9),
      entry(2, "claude", 5, { action: "note.pin" }),
      entry(1, "claude", 0),
    ];
    expect([...changeNames(entries)].toSorted(([a], [b]) => a - b)).toEqual([
      [1, 'Edited "Plan" (2 of 2)'],
      [2, 'Pinned "Plan"'],
      [3, 'Edited "Plan" (1 of 2)'],
    ]);
  });

  test("an agent is anyone but the human and the server itself", () => {
    expect(["human", "claude-code", "system"].map(isAgent)).toEqual([false, true, false]);
  });
});

test("fieldsOf says only what changed of a view's settings and a note's page", () => {
  const view = { name: "Tasks", query: "#a", layout: null, options: { sort: { by: "title" } } };
  expect(
    fieldsOf({ move: null, view: { from: view, to: { ...view, layout: "board", options: {} } } }),
  ).toEqual({
    layout: { from: "none", to: "board" },
    sort: { from: '{"by":"title"}', to: "none" },
  });
  expect(fieldsOf({ move: { from: null, to: { id: "x", title: null } }, view: null })).toEqual({
    page: { from: "the top", to: "a page deleted since" },
  });
  expect(fieldsOf({ move: null, view: { from: view, to: null } })).toEqual({});
});
