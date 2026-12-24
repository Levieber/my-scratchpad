// Laws and unit tests for note-link ranking, disambiguating context, caret keyboard stepping,
// and inline `[[` query detection / replacement.
import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { insertNoteLink, linkQuery, pickLink } from "@/modules/editor/ui/helpers/link-edit";
import {
  buildNoteLinkQuery,
  CARET_PAGE_STEP,
  noteLinkContext,
  rankLinkChoices,
  stepCaretIndex,
} from "@/modules/editor/ui/helpers/link-picker";

type StubNote = { id: string; title: string };

const tierOf = (title: string, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = title.trim().toLowerCase();
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  if (t.includes(q)) return 2;
  return 3;
};

const noteListArb = fc
  .array(
    fc.record({
      title: fc.string({ maxLength: 32 }),
    }),
    { maxLength: 30 },
  )
  .map((items) => items.map((item, idx) => ({ id: `n${idx}`, title: item.title })));

law("note-links: rankLinkChoices orders exact > prefix > substring > other stably without self", {
  statement:
    "For any list of notes, query, optional excludeId, and optional limit, rankLinkChoices excludes excludeId, never exceeds limit, sorts by exact title then prefix then substring then other (case-insensitively, trimmed), and preserves input order within each tier.",
  authority: "src/modules/editor/ui/helpers/link-picker.ts",
  limits: "Lists up to 30 notes with unique ids.",
  inputs: fc.record({
    notes: noteListArb,
    query: fc.string({ maxLength: 16 }),
    excludeIndex: fc.integer({ min: -1, max: 30 }),
    limit: fc.option(fc.integer({ min: 0, max: 35 }), { nil: undefined }),
  }),
  states: [
    "exact-title",
    "title-prefix",
    "title-substring",
    "body-only",
    "self-excluded",
    "truncated-by-limit",
    "blank-query",
  ],
  constructed: [
    {
      name: "mixed exact, prefix, substring, body-only with self excluded and limit",
      enters: [
        "exact-title",
        "title-prefix",
        "title-substring",
        "body-only",
        "self-excluded",
        "truncated-by-limit",
      ],
      input: {
        notes: [
          { id: "n0", title: "Weekly log" },
          { id: "n1", title: "Q4 Plan Draft" },
          { id: "n2", title: "Plan" },
          { id: "n3", title: "Plan for launch" },
          { id: "n4", title: "Self note" },
          { id: "n5", title: "Another plan note" },
          { id: "n6", title: "Daily scratch" },
        ],
        query: "plan",
        excludeIndex: 4,
        limit: 5,
      },
    },
    {
      name: "blank query preserves order",
      enters: ["blank-query"],
      input: {
        notes: [
          { id: "n0", title: "Beta" },
          { id: "n1", title: "Alpha" },
        ],
        query: "   ",
        excludeIndex: -1,
        limit: undefined,
      },
    },
  ],
  check: ({ notes, query, excludeIndex, limit }, reach) => {
    const excludeId =
      excludeIndex >= 0 && excludeIndex < notes.length ? notes[excludeIndex]!.id : undefined;
    const ranked = rankLinkChoices(notes, query, excludeId, limit);
    const eligible = notes.filter((n) => n.id !== excludeId);

    if (excludeId !== undefined) reach("self-excluded");
    if (!query.trim()) reach("blank-query");
    if (limit !== undefined && eligible.length > limit) reach("truncated-by-limit");

    // Never includes excluded note and respects limit.
    expect(ranked.some((n) => n.id === excludeId)).toBe(false);
    expect(ranked).toHaveLength(
      limit === undefined ? eligible.length : Math.min(eligible.length, limit),
    );

    // Tiers are monotonically non-decreasing, and order within each tier matches input order.
    const indexById = new Map(notes.map((n, i) => [n.id, i]));
    for (let i = 0; i < ranked.length; i++) {
      const cur = ranked[i]!;
      const t = tierOf(cur.title, query);
      if (query.trim()) {
        if (t === 0) reach("exact-title");
        else if (t === 1) reach("title-prefix");
        else if (t === 2) reach("title-substring");
        else reach("body-only");
      }
      if (i > 0) {
        const prev = ranked[i - 1]!;
        const prevTier = tierOf(prev.title, query);
        expect(t).toBeGreaterThanOrEqual(prevTier);
        if (t === prevTier) {
          expect(indexById.get(cur.id)!).toBeGreaterThan(indexById.get(prev.id)!);
        }
      }
    }

    // Matches reference sort on all eligible notes sliced to limit.
    const expected = eligible
      .toSorted((a, b) => tierOf(a.title, query) - tierOf(b.title, query))
      .slice(0, limit);
    expect(ranked.map((n: StubNote) => n.id)).toEqual(expected.map((n) => n.id));
  },
});

const safeFragmentArb = fc.string({ maxLength: 20 }).map((s) => s.replaceAll(/[[\]|\n]/g, ""));

const pickedLinkArb = fc
  .tuple(
    fc.stringMatching(/^[a-z0-9]{4,12}$/),
    fc
      .string({ minLength: 1, maxLength: 20 })
      .map((s) => s.replaceAll(/[[\]|\n]/g, "").trim() || "Note"),
  )
  .map(([id, title]) => `[[${id}|${title}]]`);

law(
  "text-edit: linkQuery and insertNoteLink/pickLink replace open [[ cleanly and position cursor after",
  {
    statement:
      "When the cursor is inside an open [[query on a line, linkQuery locates its exact start and query; replacing with pickLink or insertNoteLink substitutes [[query (and an immediate closing ]]) with the picked link, preserves surrounding text, puts the cursor immediately after the link, and leaves no open linkQuery.",
    authority: "src/modules/editor/ui/helpers/text-edit.ts",
    limits: "Queries contain no brackets, pipe, or newline.",
    inputs: fc.record({
      before: fc.string({ maxLength: 30 }),
      query: safeFragmentArb,
      closing: fc.boolean(),
      after: fc.string({ maxLength: 30 }),
      picked: pickedLinkArb,
    }),
    states: ["inline-open-query", "with-closing-brackets", "multiline-body"],
    constructed: [
      {
        name: "open query in multiline body with closing brackets",
        enters: ["inline-open-query", "with-closing-brackets", "multiline-body"],
        input: {
          before: "First line\nSee ",
          query: "launch",
          closing: true,
          after: " next",
          picked: "[[n1234|Launch plan]]",
        },
      },
    ],
    check: ({ before, query, closing, after, picked }, reach) => {
      // Avoid accidental `[[` right at the end of `before` shifting where the open `[[` starts.
      const prefix = before.endsWith("[") ? `${before} ` : before;
      const suffix = closing ? `]]${after}` : after;
      const value = `${prefix}[[${query}${suffix}`;
      const start = prefix.length + 2 + query.length;
      const sel = { value, start, end: start };

      if (prefix.includes("\n") || after.includes("\n")) reach("multiline-body");
      if (closing) reach("with-closing-brackets");

      const found = linkQuery(sel);
      expect(found).toEqual({ from: prefix.length, query });
      reach("inline-open-query");

      const viaPick = pickLink(sel, found!.from, picked);
      const viaInsert = insertNoteLink(sel, picked);
      expect(viaInsert).toEqual(viaPick);

      const expectedTail = suffix.replace(/^\]\]/, "");
      expect(viaInsert.value).toBe(`${prefix}${picked}${expectedTail}`);
      expect(viaInsert.start).toBe(prefix.length + picked.length);
      expect(viaInsert.end).toBe(viaInsert.start);
      expect(linkQuery(viaInsert)).toBeNull();
    },
  },
);

law("note-links: stepCaretIndex keeps active index in bounds and ArrowDown/ArrowUp invert", {
  statement:
    "For any item count, optional footer, active index, and ArrowDown/ArrowUp/PageDown/PageUp key, stepCaretIndex stays in [0, total - 1] (or 0 when empty), ArrowDown and ArrowUp invert each other, and PageDown/PageUp move monotonically within bounds.",
  authority: "src/modules/editor/ui/helpers/link-picker.ts",
  limits: "Item counts 0..60.",
  inputs: fc.record({
    itemCount: fc.integer({ min: 0, max: 60 }),
    hasFooter: fc.boolean(),
    rawActive: fc.integer({ min: 0, max: 60 }),
  }),
  states: ["empty-with-footer", "page-jump", "wraps-to-footer"],
  constructed: [
    {
      name: "empty list with footer",
      enters: ["empty-with-footer"],
      input: { itemCount: 0, hasFooter: true, rawActive: 0 },
    },
    {
      name: "long list paging and wrapping to footer",
      enters: ["page-jump", "wraps-to-footer"],
      input: { itemCount: 20, hasFooter: true, rawActive: 19 },
    },
  ],
  check: ({ itemCount, hasFooter, rawActive }, reach) => {
    const total = itemCount + (hasFooter ? 1 : 0);
    if (total === 0) {
      expect(stepCaretIndex(0, "ArrowDown", 0, false)).toBe(0);
      expect(stepCaretIndex(0, "ArrowUp", 0, false)).toBe(0);
      expect(stepCaretIndex(0, "PageDown", 0, false)).toBe(0);
      expect(stepCaretIndex(0, "PageUp", 0, false)).toBe(0);
      return;
    }

    const active = rawActive % total;
    if (itemCount === 0 && hasFooter) reach("empty-with-footer");

    const down = stepCaretIndex(active, "ArrowDown", itemCount, hasFooter);
    const up = stepCaretIndex(active, "ArrowUp", itemCount, hasFooter);
    expect(down).toBeGreaterThanOrEqual(0);
    expect(down).toBeLessThan(total);
    expect(up).toBeGreaterThanOrEqual(0);
    expect(up).toBeLessThan(total);
    if (hasFooter && down === itemCount) reach("wraps-to-footer");

    // Round trip.
    expect(stepCaretIndex(down, "ArrowUp", itemCount, hasFooter)).toBe(active);
    expect(stepCaretIndex(up, "ArrowDown", itemCount, hasFooter)).toBe(active);

    const pgDown = stepCaretIndex(active, "PageDown", itemCount, hasFooter);
    const pgUp = stepCaretIndex(active, "PageUp", itemCount, hasFooter);
    if (itemCount > CARET_PAGE_STEP) reach("page-jump");
    expect(pgDown).toBeGreaterThanOrEqual(active);
    expect(pgDown).toBeLessThan(total);
    expect(pgUp).toBeLessThanOrEqual(active);
    expect(pgUp).toBeGreaterThanOrEqual(0);
  },
});

describe("noteLinkContext and buildNoteLinkQuery", () => {
  test("disambiguates Space and parent page without duplicating when parent is the Space", () => {
    const spaces = new Map([["s1", "Engineering"]]);
    const parents = new Map([
      ["s1", "Engineering"],
      ["p1", "Backend"],
    ]);

    expect(
      noteLinkContext(
        { id: "n1", parent_id: "s1", space_id: "s1", tags: ["api", "v2"] },
        parents,
        spaces,
      ),
    ).toEqual({ place: "Engineering", tags: ["api", "v2"] });

    expect(
      noteLinkContext({ id: "n2", parent_id: "p1", space_id: "s1", tags: [] }, parents, spaces),
    ).toEqual({ place: "Engineering / Backend", tags: [] });

    // Space itself does not repeat its own name as its container.
    expect(
      noteLinkContext(
        { id: "s1", parent_id: null, space_id: "s1", tags: ["kind:space"] },
        parents,
        spaces,
      ),
    ).toEqual({ place: null, tags: ["kind:space"] });

    // Falls back to Space when parent title is not loaded yet.
    expect(
      noteLinkContext(
        { id: "n3", parent_id: "p-missing", space_id: "s1", tags: [] },
        parents,
        spaces,
      ),
    ).toEqual({ place: "Engineering", tags: [] });
  });

  test("buildNoteLinkQuery combines text query and selected tags cleanly", () => {
    expect(buildNoteLinkQuery("  roadmap ", ["q4", "product"])).toBe("roadmap #q4 #product");
    expect(buildNoteLinkQuery("", ["urgent"])).toBe("#urgent");
    expect(buildNoteLinkQuery("release", [])).toBe("release");
    expect(buildNoteLinkQuery("   ", [])).toBe("");
  });
});
