import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { propertyOf } from "@/modules/properties/domain/properties";
import { editTags, mergeTags, normTags } from "@/modules/properties/domain/tags";

describe("normTags", () => {
  test("trims, lowercases and drops blanks and repeats, keeping the order", () => {
    expect(normTags([" Todo", "idea", "TODO", "", "  "])).toEqual(["todo", "idea"]);
    expect(normTags("todo")).toEqual([]);
  });
});

describe("editTags", () => {
  test("adds after the tags it has and removes as stored, whatever the case", () => {
    expect(editTags(["a", "b"], { add: ["C", "a"], remove: [" B "] })).toEqual(["a", "c"]);
  });

  test("a tag both added and removed ends up removed; nothing given changes nothing", () => {
    expect(editTags(["a"], { add: ["x"], remove: ["X"] })).toEqual(["a"]);
    expect(editTags(["a", "b"], {})).toEqual(["a", "b"]);
  });
});

describe("mergeTags", () => {
  test("merges plain tag additions and removals from both sides", () => {
    expect(mergeTags(["a", "b"], ["b", "c"], ["a", "b", "d"])).toEqual(["b", "c", "d"]);
    expect(mergeTags(["a", "b"], ["a", "b", "c"], ["b"])).toEqual(["b", "c"]);
  });

  test("merges disjoint properties and resolves same-property edits without duplication", () => {
    expect(mergeTags(["status:todo"], ["status:doing"], ["status:todo", "due:2026-05-01"])).toEqual(
      ["status:doing", "due:2026-05-01"],
    );
    expect(mergeTags(["status:todo"], ["status:done"], ["status:blocked"])).toEqual([
      "status:done",
    ]);
    expect(
      mergeTags(
        ["status:todo", "due:2026-05-01"],
        ["status:todo"],
        ["status:doing", "due:2026-05-01"],
      ),
    ).toEqual(["status:doing"]);
  });
});

const PLAIN = ["a", "b", "c", "d"] as const;
const PROPS = ["status", "due", "priority"] as const;
const VALS = ["1", "2", "3"] as const;

const tagSet = fc
  .record({
    plain: fc.subarray([...PLAIN]),
    props: fc.record({
      status: fc.option(fc.constantFrom(...VALS), { nil: undefined }),
      due: fc.option(fc.constantFrom(...VALS), { nil: undefined }),
      priority: fc.option(fc.constantFrom(...VALS), { nil: undefined }),
    }),
  })
  .map(({ plain, props }) => [
    ...plain,
    ...PROPS.flatMap((name) => (props[name] ? [`${name}:${props[name]}`] : [])),
  ]);

law("mergeTags: 3-way set diff for plain tags and per-name merge for properties", {
  statement:
    "Plain tag additions from either side are kept and removals from either side are applied; disjoint property edits survive, same-property conflicts keep mine, and no property name is duplicated.",
  authority: "src/modules/properties/domain/tags.ts mergeTags",
  limits: "Normalized tag lists with at most one value per property name.",
  inputs: fc.record({ base: tagSet, mine: tagSet, theirs: tagSet }),
  runs: 250,
  states: ["plain-both-added", "plain-removed", "prop-disjoint", "prop-conflict"],
  constructed: [
    {
      name: "both sides add different plain tags",
      enters: ["plain-both-added"],
      input: { base: ["a"], mine: ["a", "b"], theirs: ["a", "c"] },
    },
    {
      name: "one side removes a plain tag while the other adds one",
      enters: ["plain-removed"],
      input: { base: ["a", "b"], mine: ["b", "c"], theirs: ["a", "b"] },
    },
    {
      name: "disjoint property edits on both sides",
      enters: ["prop-disjoint"],
      input: {
        base: ["status:1"],
        mine: ["status:2"],
        theirs: ["status:1", "due:3"],
      },
    },
    {
      name: "both sides change the same property to different values",
      enters: ["prop-conflict"],
      input: { base: ["status:1"], mine: ["status:2"], theirs: ["status:3"] },
    },
  ],
  check: ({ base, mine, theirs }, reach) => {
    const result = mergeTags(base, mine, theirs);
    const propNames = result.flatMap((tag) => {
      const p = propertyOf(tag);
      return p ? [p.name] : [];
    });
    expect(new Set(propNames).size).toBe(propNames.length);

    const bPlain = new Set(base.filter((t) => !propertyOf(t)));
    const mPlain = new Set(mine.filter((t) => !propertyOf(t)));
    const tPlain = new Set(theirs.filter((t) => !propertyOf(t)));
    const rPlain = new Set(result.filter((t) => !propertyOf(t)));

    const expectedPlain = new Set(
      PLAIN.filter((tag) => {
        if (bPlain.has(tag)) return mPlain.has(tag) && tPlain.has(tag);
        return mPlain.has(tag) || tPlain.has(tag);
      }),
    );
    expect(rPlain).toEqual(expectedPlain);

    if (
      PLAIN.some((t) => !bPlain.has(t) && mPlain.has(t)) &&
      PLAIN.some((t) => !bPlain.has(t) && tPlain.has(t))
    )
      reach("plain-both-added");
    if (PLAIN.some((t) => bPlain.has(t) && (!mPlain.has(t) || !tPlain.has(t))))
      reach("plain-removed");

    const val = (list: readonly string[], name: string) =>
      list.map(propertyOf).find((p) => p?.name === name)?.value;
    let minePropChanged = false;
    let theirPropChanged = false;
    for (const name of PROPS) {
      const [bv, mv, tv, rv] = [
        val(base, name),
        val(mine, name),
        val(theirs, name),
        val(result, name),
      ];
      if (mv !== bv) minePropChanged = true;
      if (tv !== bv) theirPropChanged = true;
      if (mv !== bv && tv !== bv && mv !== tv) reach("prop-conflict");
      const expected = mv === tv || tv === bv ? mv : mv === bv ? tv : mv;
      expect(rv).toBe(expected);
    }
    if (minePropChanged && theirPropChanged) reach("prop-disjoint");
  },
});
