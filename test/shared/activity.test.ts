// The activity log's sessions and words (shared/activity.ts), which `pad`, MCP and the PWA share.
import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import {
  ACTIVITY_ACTIONS,
  type ActivityEntry,
  changeName,
  changeNames,
  isAgent,
  SESSION_GAP_MS,
  sessionsOf,
} from "@/shared/activity";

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

  test("a change read twice (a page that moved under the reader) counts once", () => {
    expect(ids([entry(1, "claude", 0), entry(1, "claude", 0)])).toEqual([[1]]);
  });

  test("nothing is no session", () => expect(sessionsOf([])).toEqual([]));
});

law("sessions", {
  statement:
    "Every change is in one session, newest first; a session is one author's with no gap over 30 minutes, and two of one author's are further apart than that.",
  authority: "Issue #30, Done when: session grouping",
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
