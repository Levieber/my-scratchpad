// Rewriting [[links]] on rename (src/modules/notes/domain/links.ts) as laws: generated markdown bodies
// with links, custom text, inline code and code fences, checked for link preservation, idempotence,
// code-fence invariance and case-insensitive matching.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { inFences } from "@/modules/notes/domain/checklist";
import { linksById, noteLinks, rewriteLinks, sameTitle } from "@/modules/notes/domain/links";

const TITLES = ["Alpha", "Beta", "Café", "Plan $& $1", "Two words"] as const;
const title = fc.constantFrom(...TITLES);

const token = fc.oneof(
  fc.constantFrom("plain text", " ", ".", "[[unclosed", "[single]", "[[ ]]"),
  fc.constantFrom("`[[Alpha]]`", "``[[Beta|code]]``", "`code`"),
  title.map((t) => `[[${t}]]`),
  title.map((t) => `[[ ${t.toLowerCase()} ]]`),
  fc
    .tuple(title, fc.constantFrom("label", "keep $1", "Café"))
    .map(([t, label]) => `[[${t}|${label}]]`),
);

const line = fc.oneof(
  fc.array(token, { maxLength: 4 }).map((ts) => ts.join(" ")),
  fc.constantFrom("```", "```md", "~~~"),
);

const body = fc.array(line, { maxLength: 8 }).map((ls) => ls.join("\n"));

law(
  "rewriteLinks: rewrites matching links outside code, preserves text and code, and is idempotent",
  {
    statement:
      "For any markdown body and valid distinct titles from and to, rewriteLinks(body, from, to) replaces every [[from]] and [[from|text]] outside code fences and inline code with [[to]] / [[to|text]] (ignoring case and outer spaces on from), leaves fenced lines byte-for-byte intact, preserves link count and custom texts, leaves no link targeting from, and is idempotent.",
    authority: "src/modules/notes/domain/links.ts",
    limits: "Bodies up to 8 lines built from prose, links, inline code and fences over 5 titles.",
    inputs: fc
      .record({ body, from: title, to: title })
      .filter(({ from, to }) => !sameTitle(from, to)),
    runs: 300,
    states: ["bare", "aliased", "inline-code", "fenced", "unchanged"],
    constructed: [
      {
        name: "bare link rewritten",
        enters: ["bare"],
        input: { body: "See [[Alpha]].", from: "Alpha", to: "Beta" },
      },
      {
        name: "aliased link keeps its text",
        enters: ["aliased"],
        input: { body: "See [[ alpha |the note]].", from: "Alpha", to: "Plan $& $1" },
      },
      {
        name: "inline code stays intact",
        enters: ["inline-code", "unchanged"],
        input: { body: "Example `[[Alpha]]` here.", from: "Alpha", to: "Beta" },
      },
      {
        name: "fenced code block stays intact",
        enters: ["fenced", "unchanged"],
        input: { body: "```md\n[[Alpha]]\n```", from: "Alpha", to: "Beta" },
      },
      {
        name: "body with no matching link is unchanged",
        enters: ["unchanged"],
        input: { body: "Only [[Beta]] here.", from: "Alpha", to: "Café" },
      },
    ],
    check: ({ body: inputBody, from, to }, reach) => {
      const beforeLinks = noteLinks(inputBody);
      const out = rewriteLinks(inputBody, from, to);
      const afterLinks = noteLinks(out);

      if (out === inputBody) reach("unchanged");
      if (beforeLinks.some((l) => sameTitle(l.target, from) && l.text === l.target)) reach("bare");
      if (beforeLinks.some((l) => sameTitle(l.target, from) && l.text !== l.target))
        reach("aliased");
      if (/`[^`]*\[\[/.test(inputBody)) reach("inline-code");
      const beforeLines = inputBody.split("\n");
      const afterLines = out.split("\n");
      const fenced = inFences(beforeLines);
      if (fenced.some(Boolean)) reach("fenced");

      // Line count and fenced lines never change.
      expect(afterLines.length).toBe(beforeLines.length);
      for (let i = 0; i < beforeLines.length; i++)
        if (fenced[i]) expect(afterLines[i]).toBe(beforeLines[i]);

      // Link list preserves order, count, and custom text; every matching target becomes `to`.
      expect(afterLinks.length).toBe(beforeLinks.length);
      for (let i = 0; i < beforeLinks.length; i++) {
        const b = beforeLinks[i]!;
        const a = afterLinks[i]!;
        if (sameTitle(b.target, from)) {
          expect(a.target).toBe(to.trim());
          expect(sameTitle(a.target, from)).toBe(false);
          if (b.text !== b.target) expect(a.text).toBe(b.text);
        } else {
          expect(a).toEqual(b);
        }
      }

      // Rewriting again with the same `from` → `to` changes nothing.
      expect(rewriteLinks(out, from, to)).toBe(out);
    },
  },
);

const KNOWN = new Map(TITLES.map((t, i) => [t.toLowerCase(), { id: `id${i}`, title: t }]));
const resolveKnown = (target: string) => KNOWN.get(target.trim().toLowerCase());

law("linksById: names the same notes by id, keeps text and code, and is idempotent", {
  statement:
    "For any markdown body, linksById keeps the number of links and each link's visible text, makes every link to a known note name it by id, leaves code lines untouched, and a second pass changes nothing.",
  authority: "src/modules/notes/domain/links.ts",
  limits: "Bodies up to 8 lines over 5 titles that all resolve; resolution itself is the server's.",
  inputs: body,
  runs: 300,
  check: (input) => {
    const out = linksById(input, resolveKnown);
    const before = noteLinks(input);
    const after = noteLinks(out);
    expect(after.length).toBe(before.length);
    after.forEach((a, i) => {
      const b = before[i]!;
      expect(resolveKnown(b.target)?.id).toBe(a.target);
      // A bare link reads as the note's title, which may differ from the case typed.
      if (b.text !== b.target) expect(a.text).toBe(b.text);
    });
    const lines = input.split("\n");
    const fenced = inFences(lines);
    const outLines = out.split("\n");
    for (let i = 0; i < lines.length; i++) if (fenced[i]) expect(outLines[i]).toBe(lines[i]);
    expect(linksById(out, resolveKnown)).toBe(out);
  },
});
