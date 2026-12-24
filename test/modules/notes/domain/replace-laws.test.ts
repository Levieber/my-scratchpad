// Exact-text edits of a note's body (src/modules/notes/domain/replace.ts) as a law: generated bodies and
// edits, checked against a model that scans with indexOf and shares no code with replace.ts.
import { law } from "@test/laws";
import * as fc from "fast-check";

import { applyEdits, type Edit } from "@/modules/notes/domain/replace";

type Outcome =
  | { ok: true; body: string }
  | { ok: false; code: "matchNotFound"; index: number }
  | { ok: false; code: "ambiguousMatch"; index: number; count: number };

/** Where `old` starts in `text`, left to right, each match past the end of the one before. */
function starts(text: string, old: string): number[] {
  const found: number[] = [];
  for (let at = text.indexOf(old); at !== -1; at = text.indexOf(old, at + old.length))
    found.push(at);
  return found;
}

function model(body: string, edits: readonly Edit[]): Outcome {
  let text = body;
  for (const [index, edit] of edits.entries()) {
    const found = starts(text, edit.old);
    if (found.length === 0) return { ok: false, code: "matchNotFound", index };
    if (found.length > 1 && edit.replace_all !== true)
      return { ok: false, code: "ambiguousMatch", index, count: found.length };
    let out = "";
    let from = 0;
    for (const at of found) {
      out += text.slice(from, at) + edit.new;
      from = at + edit.old.length;
    }
    text = out + text.slice(from);
  }
  return { ok: true, body: text };
}

// A small alphabet, so old texts repeat and overlap; `$&` and `$1` are what String.replace would
// read as patterns.
const piece = fc.constantFrom("a", "b", "ab", "\n", " ", "$&", "$1", "- [ ] ");
const text = fc.array(piece, { maxLength: 10 }).map((ps) => ps.join(""));
const old = fc.array(piece, { minLength: 1, maxLength: 3 }).map((ps) => ps.join(""));
const edit: fc.Arbitrary<Edit> = fc
  .record({ old, new: text, replace_all: fc.option(fc.boolean(), { nil: undefined }) })
  .map(({ replace_all, ...e }) => (replace_all === undefined ? e : { ...e, replace_all }));

law("applyEdits: the edits in order, each on what the one before left, or the first that fails", {
  statement:
    "applyEdits(body, edits) applies each edit to the text the previous ones left, replacing its old text's one occurrence (or every non-overlapping one with replace_all) by its new text written as is; it stops at the first edit whose old text is missing (matchNotFound) or found more than once without replace_all (ambiguousMatch, with the count), naming that edit's index.",
  authority: "src/modules/notes/domain/replace.ts",
  limits: "Bodies of up to 10 pieces and up to 4 edits, from a small alphabet.",
  inputs: fc.record({ body: text, edits: fc.array(edit, { minLength: 1, maxLength: 4 }) }),
  runs: 300,
  states: ["applied", "not-found", "ambiguous", "all", "chained"],
  constructed: [
    {
      name: "one edit, one match",
      enters: ["applied"],
      input: { body: "a b", edits: [{ old: "a", new: "c" }] },
    },
    {
      name: "a missing old text",
      enters: ["not-found"],
      input: { body: "a", edits: [{ old: "b", new: "c" }] },
    },
    {
      name: "two matches without replace_all",
      enters: ["ambiguous"],
      input: { body: "a a", edits: [{ old: "a", new: "c" }] },
    },
    {
      name: "two matches with replace_all",
      enters: ["all", "applied"],
      input: { body: "a a", edits: [{ old: "a", new: "c", replace_all: true }] },
    },
    {
      name: "a later edit matches what an earlier one wrote",
      enters: ["chained", "applied"],
      input: {
        body: "a",
        edits: [
          { old: "a", new: "b$&" },
          { old: "b$&", new: "c" },
        ],
      },
    },
  ],
  model: ({ body, edits }) => model(body, edits),
  run: ({ body, edits }, reach) => {
    const out = applyEdits(body, edits);
    if (out.ok) reach("applied");
    else reach(out.code === "matchNotFound" ? "not-found" : "ambiguous");
    if (edits.some((e) => e.replace_all && starts(body, e.old).length > 1)) reach("all");
    if (edits.slice(1).some((e) => !body.includes(e.old))) reach("chained");
    return out;
  },
});
