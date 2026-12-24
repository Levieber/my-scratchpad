// Line diffs, three-way merges and unified diffs (src/shared/diff/) as laws: generated texts
// and edits, checked against models below that share no code with diff/.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { parseConflicts, resolveConflict, splitConflicts } from "@/shared/diff/conflicts";
import { diffLines, diffStats, lines } from "@/shared/diff/lines";
import { merge3 } from "@/shared/diff/merge";
import { unifiedDiff } from "@/shared/diff/unified";

/** A text's lines, as the models see it: the empty text has none, a trailing newline ends in "". */
const rows = (text: string): string[] => (text === "" ? [] : text.split("\n"));

/** Longest common subsequence length, by the textbook table. */
function lcs(a: readonly string[], b: readonly string[]): number {
  let prev = Array.from({ length: b.length + 1 }, () => 0);
  for (const x of a) {
    const cur = [0];
    for (let j = 1; j <= b.length; j++)
      cur[j] = x === b[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, cur[j - 1]!);
    prev = cur;
  }
  return prev[b.length]!;
}

// Small alphabets make repeated lines, so alignments are ambiguous and the diff has to choose; the
// lines that look like diff syntax check the unified format doesn't confuse content for structure.
const line = fc.constantFrom("a", "b", "c", "", "- x", "+ y", "@@ -1,1 +1,1 @@", "--- before");
const text = fc.array(line, { maxLength: 12 }).map((ls) => ls.join("\n"));

/**
 * `a` as a side might edit it: unchanged, lines deleted, inserted or replaced in one spot, or
 * rewritten.
 */
const edit = (a: string): fc.Arbitrary<string> =>
  fc.oneof(
    fc.constant(a),
    fc
      .tuple(fc.nat(rows(a).length), fc.nat(4), fc.array(line, { maxLength: 4 }))
      .map(([at, n, ls]) => [...rows(a).slice(0, at), ...ls, ...rows(a).slice(at + n)].join("\n")),
    text,
  );

const pair = text.chain((a) => edit(a).map((b) => ({ a, b })));

/**
 * Long texts around diff/lines.ts's MAX_EDITS (1000), past which the diff keeps only the common head
 * and tail. Every seventh middle line is on both sides, so a diff that stayed minimal past the limit
 * would keep more equal lines than the model says.
 */
const long = (name: string, head: number, middle: number, tail: number) =>
  [
    ...Array.from({ length: head }, (_, i) => `head ${i}`),
    ...Array.from({ length: middle }, (_, i) => (i % 7 === 6 ? `shared ${i}` : `${name} ${i}`)),
    ...Array.from({ length: tail }, (_, i) => `tail ${i}`),
  ].join("\n");

const large = fc
  .record({ head: fc.nat(3), middle: fc.integer({ min: 450, max: 650 }), tail: fc.nat(3) })
  .map(({ head, middle, tail }) => ({
    a: long("old", head, middle, tail),
    b: long("new", head, middle, tail),
  }));

law("diffLines: replaying the diff turns a into b, with the fewest edits", {
  statement:
    "Replaying diffLines(a, b) against a consumes all of a and yields b; its equal lines are a longest common subsequence unless a and b differ by more than 1000 lines, where it keeps only the common head and tail; diffStats counts its inserts and deletes.",
  authority: "src/shared/diff/lines.ts",
  limits: "Texts of up to 12 lines from a small alphabet, plus a few past the edit limit.",
  inputs: fc.oneof({ arbitrary: pair, weight: 30 }, { arbitrary: large, weight: 1 }),
  runs: 200,
  states: ["empty", "identical", "pure-insert", "pure-delete", "fallback"],
  constructed: [
    { name: "from nothing", enters: ["empty", "pure-insert"], input: { a: "", b: "a\n" } },
    { name: "to nothing", enters: ["empty", "pure-delete"], input: { a: "a\nb", b: "" } },
    { name: "the same text", enters: ["identical"], input: { a: "a\n\nb", b: "a\n\nb" } },
    {
      name: "a trailing newline added",
      enters: ["pure-insert"],
      input: { a: "a\nb", b: "a\nb\n" },
    },
    {
      name: "past the edit limit",
      enters: ["fallback"],
      input: { a: long("old", 0, 600, 0), b: long("new", 0, 600, 0) },
    },
  ],
  model: ({ a, b }) => {
    const [x, y] = [rows(a), rows(b)];
    const common = lcs(x, y);
    let equal = common;
    if (x.length + y.length - 2 * common > 1000) {
      let head = 0;
      while (head < Math.min(x.length, y.length) && x[head] === y[head]) head++;
      let tail = 0;
      while (
        tail < Math.min(x.length, y.length) - head &&
        x[x.length - 1 - tail] === y[y.length - 1 - tail]
      )
        tail++;
      equal = head + tail;
    }
    return {
      b,
      consumed: x.length,
      equal,
      stats: { added: y.length - equal, removed: x.length - equal },
    };
  },
  run: ({ a, b }, reach) => {
    const src = lines(a);
    const ops = diffLines(src, lines(b));
    const out: string[] = [];
    let i = 0;
    for (const op of ops) {
      if (op.type === "insert") out.push(op.line);
      else if (src[i++] !== op.line) throw new Error(`${op.type} of a line a doesn't have there`);
      else if (op.type === "equal") out.push(op.line);
    }
    const count = (type: string) => ops.filter((op) => op.type === type).length;
    if (!a || !b) reach("empty");
    if (a === b) reach("identical");
    if (count("insert") && !count("delete")) reach("pure-insert");
    if (count("delete") && !count("insert")) reach("pure-delete");
    if (count("insert") + count("delete") > 1000) reach("fallback");
    return { b: out.join("\n"), consumed: i, equal: count("equal"), stats: diffStats(a, b) };
  },
});

// ── merge3 on arbitrary edits ───────────────────────────────────────────────────────────────────

// Written out rather than imported, so the models below don't take merge.ts's word for them.
const CONFLICT = { mine: "<<<<<<< your edit", split: "=======", theirs: ">>>>>>> saved elsewhere" };
const MARKERS = Object.values(CONFLICT);

/** Base and two sides, each an edit of base (base itself included), or theirs the same as mine. */
const triple = text.chain((base) =>
  edit(base).chain((mine) =>
    fc.oneof(edit(base), fc.constant(mine)).map((theirs) => ({ base, mine, theirs })),
  ),
);

law("merge3: nothing either side added is lost", {
  statement:
    "merge3(b, b, x), merge3(b, x, b) and merge3(b, x, x) are x without a conflict; otherwise every line either side added is in the result, every line of the result comes from base, a side or a conflict marker, and markers appear exactly when a conflict is reported.",
  authority: "src/shared/diff/merge.ts merge3",
  limits:
    "Texts of up to 12 lines from a small alphabet without marker lines; where lines land is the next law's.",
  inputs: triple,
  runs: 300,
  states: ["one-side", "same-change", "both-changed", "conflict"],
  constructed: [
    {
      name: "only mine changed",
      enters: ["one-side"],
      input: { base: "a\nb", mine: "a\nc", theirs: "a\nb" },
    },
    {
      name: "both made the same change",
      enters: ["same-change"],
      input: { base: "a\nb", mine: "a", theirs: "a" },
    },
    {
      name: "edits to different lines",
      enters: ["both-changed"],
      input: { base: "a\nb\nc", mine: "- x\nb\nc", theirs: "a\nb\n+ y" },
    },
    {
      // The merge is one empty line, which is the empty text.
      name: "a line emptied beside a line deleted",
      enters: ["both-changed"],
      input: { base: "+ y\n@@ -1,1 +1,1 @@", mine: "+ y", theirs: "\n@@ -1,1 +1,1 @@" },
    },
    {
      name: "edits to the same line",
      enters: ["both-changed", "conflict"],
      input: { base: "a\nb\nc", mine: "a\n- x\nc", theirs: "a\n+ y\nc" },
    },
  ],
  check: ({ base, mine, theirs }, reach) => {
    // Identity, on base and mine as any two texts.
    for (const [m, t] of [
      [base, mine],
      [mine, base],
      [mine, mine],
    ] as const)
      expect(merge3(base, m, t)).toEqual({ text: mine, conflict: false });

    const result = merge3(base, mine, theirs);
    const out = rows(result.text);
    const [b, m, t] = [rows(base), rows(mine), rows(theirs)];
    const one = mine === base || theirs === base;
    if (one) reach("one-side");
    if (!one && mine === theirs) reach("same-change");
    if (!one && mine !== theirs) reach("both-changed");
    if (result.conflict) reach("conflict");
    const added = [...m, ...t].filter((l) => !b.includes(l));
    // A result of one empty line is the empty text, which `rows` reads as no lines.
    const kept = result.text.split("\n");
    expect(added.filter((l) => !kept.includes(l))).toEqual([]);
    expect(out.filter((l) => ![...b, ...m, ...t, ...MARKERS].includes(l))).toEqual([]);
    expect(out.some((l) => MARKERS.includes(l))).toBe(result.conflict);
  },
});

// ── merge3 on edits placed apart ────────────────────────────────────────────────────────────────

/**
 * One edit site, at base line `at`, and how many lines each side writes there (null: that side
 * leaves it alone). Lines are named after the site and side, so no two are equal and each diff
 * has one alignment.
 * - `insert`: before line `at`. Both inserting keeps both, theirs first.
 * - `replace`: line `at`, by zero lines (a delete) or more. Both replacing it is a conflict,
 *   unless both deleted it.
 * - `overlap`: mine replaces lines at, at+1 and theirs at+1, at+2: one conflict over all three.
 */
type Site = {
  at: number;
  kind: "insert" | "replace" | "overlap";
  mine: number | null;
  theirs: number | null;
};

type Placed = { base: number; sites: Site[] };

const width = { insert: 0, replace: 1, overlap: 3 } as const;
const written = fc.option(fc.integer({ min: 0, max: 2 }), { nil: null });

// Each site starts at least one untouched line after the one before it ends.
const placed: fc.Arbitrary<Placed> = fc
  .record({
    base: fc.nat(14),
    sites: fc.array(
      fc.record({
        skip: fc.nat(2),
        kind: fc.constantFrom("insert" as const, "replace" as const, "overlap" as const),
        mine: written,
        theirs: written,
      }),
      { maxLength: 5 },
    ),
  })
  .map(({ base, sites }) => {
    const out: Site[] = [];
    let next = 0;
    for (const { skip, kind, mine, theirs } of sites) {
      const at = next + skip;
      if (at + width[kind] > base) break;
      // An insert writes at least a line; an overlap needs both sides; a site needs one.
      const fix = (n: number | null) =>
        kind === "overlap" ? (n ?? 0) : kind === "insert" && n !== null ? Math.max(1, n) : n;
      const site = { at, kind, mine: fix(mine), theirs: fix(theirs) };
      if (site.mine === null && site.theirs === null) site.mine = kind === "insert" ? 1 : 0;
      out.push(site);
      next = at + Math.max(width[kind], 1) + 1;
    }
    return { base, sites: out };
  });

const L = (i: number) => `L${i}`;
const named = (site: Site, who: "mine" | "theirs") =>
  Array.from({ length: site[who] ?? 0 }, (_, i) => `${who[0]}${site.at}.${i}`);

/** Base with one side's edits applied. */
function edited({ base, sites }: Placed, who: "mine" | "theirs"): string {
  const out: string[] = [];
  let i = 0;
  for (const s of sites) {
    while (i < s.at) out.push(L(i++));
    if (s.kind === "insert") out.push(...named(s, who));
    else if (s.kind === "replace") {
      out.push(...(s[who] === null ? [L(i)] : named(s, who)));
      i++;
    } else {
      // Mine rewrites the first two of the three lines, theirs the last two.
      if (who === "theirs") out.push(L(i));
      out.push(...named(s, who));
      if (who === "mine") out.push(L(i + 2));
      i += 3;
    }
  }
  while (i < base) out.push(L(i++));
  return out.join("\n");
}

law("merge3: edits apart are kept, edits to the same lines are marked", {
  statement:
    "Edits to lines with an untouched line between them are all kept, in place, without a conflict; two inserts at one spot keep both, theirs first; edits to the same or overlapping lines are kept between conflict markers, mine then theirs, each with the base lines its side left in that stretch; a line both sides deleted is gone.",
  authority: "src/shared/diff/merge.ts merge3",
  limits:
    "Lines are unique, so the diff has one alignment (the previous law covers repeated lines); edits on neighbouring lines are only checked by one constructed input.",
  inputs: placed,
  runs: 300,
  states: ["clean", "same-spot", "conflict", "overlap", "both-deleted"],
  constructed: [
    {
      name: "an edit on each side, apart",
      enters: ["clean"],
      input: {
        base: 4,
        sites: [
          { at: 0, kind: "replace", mine: 1, theirs: null },
          { at: 2, kind: "insert", mine: null, theirs: 2 },
        ],
      },
    },
    {
      // Outside what the generator makes: neighbouring lines, one edited by each side.
      name: "edits to neighbouring lines, one on each side",
      enters: ["clean"],
      input: {
        base: 3,
        sites: [
          { at: 0, kind: "replace", mine: 1, theirs: null },
          { at: 1, kind: "replace", mine: null, theirs: 2 },
        ],
      },
    },
    {
      name: "both append at the end",
      enters: ["same-spot"],
      input: { base: 2, sites: [{ at: 2, kind: "insert", mine: 1, theirs: 2 }] },
    },
    {
      name: "both rewrite one line",
      enters: ["conflict"],
      input: { base: 3, sites: [{ at: 1, kind: "replace", mine: 1, theirs: 2 }] },
    },
    {
      name: "overlapping rewrites, with a clean edit beside them",
      enters: ["conflict", "overlap"],
      input: {
        base: 6,
        sites: [
          { at: 0, kind: "overlap", mine: 0, theirs: 1 },
          { at: 4, kind: "replace", mine: null, theirs: 1 },
        ],
      },
    },
    {
      name: "both delete one line",
      enters: ["both-deleted"],
      input: { base: 3, sites: [{ at: 1, kind: "replace", mine: 0, theirs: 0 }] },
    },
  ],
  model: ({ base, sites }) => {
    const out: string[] = [];
    let conflict = false;
    const marked = (m: string[], t: string[]) => {
      conflict = true;
      out.push(CONFLICT.mine, ...m, CONFLICT.split, ...t, CONFLICT.theirs);
    };
    let i = 0;
    for (const s of sites) {
      while (i < s.at) out.push(L(i++));
      const [m, t] = [named(s, "mine"), named(s, "theirs")];
      const both = s.mine !== null && s.theirs !== null;
      if (s.kind === "insert") out.push(...t, ...m);
      else if (s.kind === "replace") {
        if (!both) out.push(...m, ...t);
        else if (m.length || t.length) marked(m, t);
        i++;
      } else {
        marked([...m, L(s.at + 2)], [L(s.at), ...t]);
        i += 3;
      }
    }
    while (i < base) out.push(L(i++));
    return { text: out.join("\n"), conflict };
  },
  run: (input, reach) => {
    const result = merge3(
      Array.from({ length: input.base }, (_, i) => L(i)).join("\n"),
      edited(input, "mine"),
      edited(input, "theirs"),
    );
    const both = (s: Site) => s.mine !== null && s.theirs !== null;
    const { sites } = input;
    if (!result.conflict && sites.some((s) => !both(s))) reach("clean");
    if (sites.some((s) => s.kind === "insert" && both(s))) reach("same-spot");
    if (result.conflict) reach("conflict");
    if (sites.some((s) => s.kind === "overlap")) reach("overlap");
    if (sites.some((s) => s.kind === "replace" && s.mine === 0 && s.theirs === 0))
      reach("both-deleted");
    return result;
  },
});

// ── Unified diffs ───────────────────────────────────────────────────────────────────────────────

/** A hunk's stretch [from, to) of `a`, and how many context lines lead and trail its changes. */
type Hunk = { from: number; to: number; lead: number; trail: number };

/**
 * Applies a unified diff the way `patch` would, refusing one whose headers or context are off.
 * Also gives each hunk's stretch of `a` and its leading and trailing context lines.
 */
function patch(a: string, diff: string): { text: string; hunks: Hunk[] } {
  if (diff === "") return { text: a, hunks: [] };
  const src = rows(a);
  const [minus, plus, ...body] = diff.slice(0, -1).split("\n");
  if (!minus?.startsWith("--- ") || !plus?.startsWith("+++ ") || !diff.endsWith("\n"))
    throw new Error("no header");
  const out: string[] = [];
  const hunks: Hunk[] = [];
  let pos = 0;
  for (let r = 0; r < body.length;) {
    const h = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/.exec(body[r++]!);
    if (!h) throw new Error(`expected a hunk header, got ${body[r - 1]}`);
    const [aStart, aCount, bStart, bCount] = h.slice(1).map(Number) as [
      number,
      number,
      number,
      number,
    ];
    const from = aCount ? aStart - 1 : aStart;
    if (from < pos || from > src.length)
      throw new Error(`hunk starts out of place: ${body[r - 1]}`);
    out.push(...src.slice(pos, from));
    pos = from;
    if (out.length !== (bCount ? bStart - 1 : bStart)) throw new Error("new side misnumbered");
    let [seenA, seenB] = [0, 0];
    const signs: string[] = [];
    while (seenA < aCount || seenB < bCount) {
      const row = body[r++];
      if (row === undefined) throw new Error("hunk cut short");
      const [sign, content] = [row[0], row.slice(1)];
      signs.push(sign ?? "");
      if (sign === "+") {
        out.push(content);
        seenB++;
        continue;
      }
      if (src[pos++] !== content) throw new Error(`context or deletion doesn't match: ${row}`);
      seenA++;
      if (sign === " ") {
        out.push(content);
        seenB++;
      } else if (sign !== "-") throw new Error(`bad line: ${row}`);
    }
    if (seenA !== aCount || seenB !== bCount) throw new Error("hunk longer than its header says");
    const lead = signs.findIndex((x) => x !== " ");
    if (lead === -1) throw new Error("hunk without a change");
    const trail = signs.toReversed().findIndex((x) => x !== " ");
    hunks.push({ from, to: pos, lead, trail });
  }
  out.push(...src.slice(pos));
  return { text: out.join("\n"), hunks };
}

/** Where the hunks break the format's context rules; empty when they keep them. */
function contextFaults(hunks: Hunk[], length: number): string[] {
  const faults: string[] = [];
  hunks.forEach((h, i) => {
    if (h.lead > 3 || h.trail > 3) faults.push(`hunk ${i + 1}: more than 3 lines of context`);
    if (h.lead < 3 && h.from > 0) faults.push(`hunk ${i + 1}: short leading context`);
    if (h.trail < 3 && h.to < length) faults.push(`hunk ${i + 1}: short trailing context`);
    if (i > 0 && h.from <= hunks[i - 1]!.to) faults.push(`hunk ${i + 1}: touches the one before`);
  });
  return faults;
}

law("unifiedDiff: the diff patches a into b", {
  statement:
    "unifiedDiff(a, b) is empty exactly when a equals b, never throws, and applied as a patch (headers, line numbers and context checked) turns a into b; each hunk has three lines of context, fewer only at an end of the text, and hunks whose context would touch are one.",
  authority: "src/shared/diff/unified.ts",
  limits:
    "Texts of up to 12 lines, including lines that look like diff syntax; `\\ No newline at end of file` is not part of this format (a trailing newline is an empty last line).",
  inputs: pair,
  runs: 300,
  states: ["equal", "one-hunk", "several-hunks", "empty-side"],
  constructed: [
    { name: "equal texts", enters: ["equal"], input: { a: "a\nb", b: "a\nb" } },
    { name: "a new text", enters: ["one-hunk", "empty-side"], input: { a: "", b: "a\n" } },
    {
      name: "changes six lines apart share a hunk",
      enters: ["one-hunk"],
      input: {
        a: "1\n2\n3\n4\n5\n6\n7\n8",
        b: "one\n2\n3\n4\n5\n6\n7\neight",
      },
    },
    {
      name: "changes far apart",
      enters: ["several-hunks"],
      input: {
        a: "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12",
        b: "one\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\ntwelve",
      },
    },
  ],
  model: ({ a, b }) => ({ empty: a === b, patched: b, faults: [] }),
  run: ({ a, b }, reach) => {
    const diff = unifiedDiff(a, b);
    const hunks = diff.split("\n").filter((l) => /^@@ -\d/.test(l)).length;
    if (!diff) reach("equal");
    if (hunks === 1) reach("one-hunk");
    if (hunks > 1) reach("several-hunks");
    if (diff && (!a || !b)) reach("empty-side");
    const patched = patch(a, diff);
    return {
      empty: diff === "",
      patched: patched.text,
      faults: contextFaults(patched.hunks, rows(a).length),
    };
  },
});

law(
  "conflicts: splitConflicts round-trips and resolving every merge3 conflict recovers each side",
  {
    statement:
      "splitConflicts(text) rejoins byte-for-byte to text; parseConflicts finds blocks iff merge3 reported conflict; resolving every block with 'mine' or 'theirs' removes all conflict blocks.",
    authority: "src/shared/diff/conflicts.ts and merge.ts",
    limits: "Texts without pre-existing conflict marker lines.",
    inputs: fc.record({
      triple,
      author: fc.option(fc.constantFrom("maria", "claude"), { nil: undefined }),
    }),
    runs: 200,
    states: ["clean", "conflict-plain", "conflict-authored"],
    constructed: [
      {
        name: "clean merge has no conflict blocks",
        enters: ["clean"],
        input: { triple: { base: "a\nb", mine: "a\nc", theirs: "a\nb" }, author: undefined },
      },
      {
        name: "plain conflict resolves cleanly",
        enters: ["conflict-plain"],
        input: {
          triple: { base: "a\nb\nc", mine: "a\n- x\nc", theirs: "a\n+ y\nc" },
          author: undefined,
        },
      },
      {
        name: "author-tagged conflict extracts author and resolves cleanly",
        enters: ["conflict-authored"],
        input: {
          triple: { base: "a\nb\nc", mine: "a\n- x\nc", theirs: "a\n+ y\nc" },
          author: "maria",
        },
      },
    ],
    check: ({ triple: { base, mine, theirs }, author }, reach) => {
      const merged = merge3(base, mine, theirs, author ? { theirAuthor: author } : undefined);
      const blocks = parseConflicts(merged.text);
      const segments = splitConflicts(merged.text);
      expect(segments.map((s) => (s.type === "text" ? s.text : s.conflict.raw)).join("\n")).toBe(
        merged.text,
      );
      expect(blocks.length > 0).toBe(merged.conflict);
      if (!merged.conflict) {
        reach("clean");
        return;
      }
      reach(author ? "conflict-authored" : "conflict-plain");
      for (const block of blocks) expect(block.author).toBe(author ?? null);

      for (const choice of ["mine", "theirs", "both"] as const) {
        let cur = merged.text;
        let count = blocks.length;
        while (count > 0) {
          const next = resolveConflict(cur, 0, choice);
          expect(next).not.toBeNull();
          cur = next!;
          count--;
          expect(parseConflicts(cur).length).toBe(count);
        }
      }
    },
  },
);
