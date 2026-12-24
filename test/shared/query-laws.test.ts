// The search grammar (src/modules/search/domain/query.ts) as laws: arbitrary strings for what must never break,
// generated operator combinations for what each one means.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { type ParsedQuery, parseQuery, tokens, tokenSpans } from "@/modules/search/domain/query";

// Characters that steer the tokenizer, mixed with any unicode (lone surrogates and all).
const steering = fc.string({
  unit: fc.constantFrom(...'ab#-|:*"in \t\n é日😀'.split("")),
  maxLength: 30,
});
const anything = fc.oneof(steering, fc.string({ unit: "binary", maxLength: 30 }));

law("tokenSpans: the words of a query slice back out of it", {
  statement:
    "For any string, tokenSpans and parseQuery don't throw; each span is the exact, non-empty substring it claims, the spans come in order with whitespace, and only whitespace, between them, a span holds whitespace only between closed quotes or in a page title still being typed, and tokens are the spans' texts.",
  authority: "src/modules/search/domain/query.ts",
  limits: "Up to 30 characters.",
  inputs: anything,
  runs: 500,
  states: ["empty", "quoted-in", "unclosed-in", "stray-quote"],
  constructed: [
    { name: "nothing but whitespace", enters: ["empty"], input: " \t\n" },
    { name: "a quoted page title", enters: ["quoted-in"], input: 'in:"Two words" #a' },
    { name: "a page title still being typed", enters: ["unclosed-in"], input: '#a in:"Two wo' },
    { name: "a quote that is a character", enters: ["stray-quote"], input: '27" monitor #buy' },
  ],
  check: (q, reach) => {
    const spans = tokenSpans(q);
    const texts = spans.map((s) => s.text);
    expect(spans.map((s) => q.slice(s.start, s.end))).toEqual(texts);
    spans.forEach((s, i) => {
      expect(s.end).toBeGreaterThan(s.start);
      // Spans that touch would be one word split in two, say at a quote.
      if (i > 0) expect(s.start).toBeGreaterThan(spans[i - 1]!.end);
    });
    let rest = q;
    for (const s of spans.toReversed()) rest = rest.slice(0, s.start) + rest.slice(s.end);
    expect(rest).toMatch(/^\s*$/);
    expect(tokens(q)).toEqual(texts);
    // The tokenizer reads `in:` in any case, as parseQuery does.
    for (const t of texts)
      expect(t.replace(/"[^"]*"/g, "").replace(/^in:"[^"]*$/i, "")).not.toMatch(/\s/);
    parseQuery(q);

    if (!spans.length) reach("empty");
    for (const t of texts) {
      if (/^in:".*"$/is.test(t)) reach("quoted-in");
      else if (/^in:"[^"]*$/i.test(t)) reach("unclosed-in");
      else if (t.split('"').length % 2 === 0) reach("stray-quote");
    }
  },
});

// ── What each operator means ────────────────────────────────────────────────────────────────────

type Clause =
  | { op: "word"; value: string }
  | { op: "tag" | "not-tag"; value: string }
  | { op: "group" | "not-group"; values: string[] }
  | { op: "kind" | "not-kind" | "author" | "not-author"; value: string }
  | { op: "in"; value: string; quoted: boolean }
  | { op: "half-typed"; value: string };

// Words that look close to operators but aren't one.
const WORDS = ["plan", "Draft", "foo-bar", "-draft", "naïve", "日本", "x:y", "a|b"];
const TAGS = ["todo", "Work", "a-b", "status:done"];
const PREFIXES = ["status:*", "P:*"];
const HALF_TYPED = ["#", "-", "#|", "-#", "kind:", "author:", "in:", "-kind:", "-author:", 'in:""'];

const clause: fc.Arbitrary<Clause> = fc.oneof(
  fc.record({ op: fc.constant("word" as const), value: fc.constantFrom(...WORDS) }),
  fc.record({
    op: fc.constantFrom("tag" as const, "not-tag" as const),
    value: fc.constantFrom(...TAGS, ...PREFIXES),
  }),
  fc.record({
    op: fc.constantFrom("group" as const, "not-group" as const),
    values: fc.array(fc.constantFrom(...TAGS, ...PREFIXES), { minLength: 2, maxLength: 3 }),
  }),
  fc.record({
    op: fc.constantFrom("kind" as const, "not-kind" as const),
    value: fc.constantFrom("note", "Reference"),
  }),
  fc.record({
    op: fc.constantFrom("author" as const, "not-author" as const),
    value: fc.constantFrom("human", "agent", "Claude-Code"),
  }),
  fc.oneof(
    fc.record({
      op: fc.constant("in" as const),
      value: fc.constantFrom("page-0001", "Plans"),
      quoted: fc.boolean(),
    }),
    fc.record({
      op: fc.constant("in" as const),
      value: fc.constantFrom("Two words", " padded ", "Ünï cödé"),
      quoted: fc.constant(true),
    }),
  ),
  fc.record({ op: fc.constant("half-typed" as const), value: fc.constantFrom(...HALF_TYPED) }),
);

type Query = { clauses: Clause[]; gaps: string[]; open: boolean };

/** How a clause is written. A group's later tags drop their `#` half the time (`#a|b`). */
const written = (c: Clause): string => {
  if ("values" in c)
    return (
      (c.op === "not-group" ? "-" : "") + c.values.map((v, i) => (i % 2 ? v : `#${v}`)).join("|")
    );
  if (c.op === "word" || c.op === "half-typed") return c.value;
  if (c.op === "tag") return `#${c.value}`;
  if (c.op === "not-tag") return `-#${c.value}`;
  if (c.op === "in") return c.quoted ? `in:"${c.value}"` : `in:${c.value}`;
  return `${c.op.replace("not-", "-")}:${c.value}`;
};

/** The query: clauses between whitespace; `open` leaves a last quoted page title unclosed. */
const render = ({ clauses, gaps, open }: Query) => {
  const words = clauses.map(written);
  if (open) words[words.length - 1] = words.at(-1)!.replace(/"$/, "");
  return (
    gaps[0] + words.map((w, i) => w + (open && i === words.length - 1 ? "" : gaps[i + 1])).join("")
  );
};

law("parseQuery: each operator lands in its field", {
  statement:
    "A query of words and operators parses to: the words, in order, as text; the last author and page; plain tags in `tags`; prefixes and OR groups in `anyTags`; exclusions in `notTags` and `notAuthors`; a retired `kind:` as the `reference` tag (`kind:reference` and `-kind:note` need it, once; `kind:note` and `-kind:reference` exclude it, once); operators and tags lowercased, page titles kept as written; half-typed operators nowhere.",
  authority: "src/modules/search/domain/query.ts parseQuery",
  limits:
    "Quotes appear only around page titles (a quote elsewhere pairs with the next one: the previous law covers that); any whitespace separates.",
  inputs: fc
    .array(clause, { maxLength: 8 })
    .chain((clauses) =>
      fc.record({
        clauses: fc.constant(clauses),
        gaps: fc.array(fc.constantFrom("", " ", "  ", "\t", "\n "), {
          minLength: clauses.length + 1,
          maxLength: clauses.length + 1,
        }),
        open: fc.boolean(),
      }),
    )
    .map((q) => {
      const last = q.clauses.at(-1);
      // Clauses touch only where nothing follows; a title is left open only at the end.
      const gaps = q.gaps.map((g, i) => (i > 0 && i < q.clauses.length && !g ? " " : g));
      return { ...q, gaps, open: q.open && last?.op === "in" && last.quoted };
    }),
  runs: 500,
  states: ["prefix", "group", "negated", "quoted-in", "open-in", "half-typed", "kind-twice"],
  constructed: [
    {
      name: "every operator once",
      enters: ["prefix", "group", "negated", "quoted-in"],
      input: {
        clauses: [
          { op: "word", value: "plan" },
          { op: "tag", value: "Work" },
          { op: "tag", value: "status:*" },
          { op: "group", values: ["todo", "P:*"] },
          { op: "not-group", values: ["a-b", "status:done"] },
          { op: "kind", value: "Reference" },
          { op: "not-author", value: "agent" },
          { op: "in", value: "Two words", quoted: true },
        ],
        gaps: ["", " ", " ", " ", " ", " ", " ", " ", ""],
        open: false,
      },
    },
    {
      name: "a page title still being typed",
      enters: ["open-in"],
      input: {
        clauses: [
          { op: "tag", value: "todo" },
          { op: "in", value: "Two words", quoted: true },
        ],
        gaps: ["", " ", ""],
        open: true,
      },
    },
    {
      name: "half-typed operators, and a kind given twice",
      enters: ["half-typed", "kind-twice"],
      input: {
        clauses: [
          { op: "kind", value: "note" },
          { op: "half-typed", value: "kind:" },
          { op: "half-typed", value: "#|" },
          { op: "kind", value: "Reference" },
        ],
        gaps: [" ", " ", "\t", " ", " "],
        open: false,
      },
    },
  ],
  model: ({ clauses }): ParsedQuery => {
    const lower = (s: string) => s.toLowerCase();
    const words: string[] = [];
    const tags: string[] = [];
    const anyTags: string[][] = [];
    const notTags: string[] = [];
    const notAuthors: string[] = [];
    let author: string | undefined;
    let page: string | undefined;
    for (const c of clauses) {
      if (c.op === "word") words.push(c.value);
      else if (c.op === "tag") {
        if (c.value.endsWith("*")) anyTags.push([lower(c.value)]);
        else tags.push(lower(c.value));
      } else if (c.op === "not-tag") notTags.push(lower(c.value));
      else if (c.op === "group") anyTags.push(c.values.map(lower));
      else if (c.op === "not-group") notTags.push(...c.values.map(lower));
      else if (c.op === "kind" || c.op === "not-kind") {
        const needs = (lower(c.value) === "reference") === (c.op === "kind");
        const list = needs ? tags : notTags;
        if (!list.includes("reference")) list.push("reference");
      } else if (c.op === "author") author = lower(c.value);
      else if (c.op === "not-author") notAuthors.push(lower(c.value));
      // An open title runs to the end of the query, which is where it ends here.
      else if (c.op === "in") page = c.value;
    }
    return {
      text: words.join(" "),
      ...(author && { author }),
      tags,
      ...(page && { in: page }),
      ...(anyTags.length && { anyTags }),
      ...(notTags.length && { notTags }),
      ...(notAuthors.length && { notAuthors }),
    };
  },
  run: (q, reach) => {
    const { clauses } = q;
    if (clauses.some((c) => (c.op === "tag" || c.op === "not-tag") && c.value.endsWith("*")))
      reach("prefix");
    if (clauses.some((c) => c.op === "group")) reach("group");
    if (clauses.some((c) => c.op.startsWith("not-"))) reach("negated");
    if (clauses.some((c) => c.op === "in" && c.quoted) && !q.open) reach("quoted-in");
    if (q.open) reach("open-in");
    if (clauses.some((c) => c.op === "half-typed")) reach("half-typed");
    if (clauses.filter((c) => c.op === "kind" || c.op === "not-kind").length > 1)
      reach("kind-twice");
    return parseQuery(render(q));
  },
});
