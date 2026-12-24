import { describe, expect, test } from "bun:test";

import { applyEdits } from "@/modules/notes/domain/replace";

describe("applyEdits", () => {
  test("replaces the one place each old text is found, in order", () => {
    expect(
      applyEdits("- [ ] ship\n- [ ] test", [
        { old: "- [ ] test", new: "- [x] test" },
        { old: "ship", new: "ship it" },
      ]),
    ).toEqual({ ok: true, body: "- [ ] ship it\n- [x] test" });
  });

  test("a later edit sees what an earlier one wrote", () => {
    expect(
      applyEdits("draft", [
        { old: "draft", new: "final draft" },
        { old: "final", new: "last" },
      ]),
    ).toEqual({ ok: true, body: "last draft" });
  });

  test("an old text found nowhere names its edit", () => {
    expect(
      applyEdits("a b", [
        { old: "a", new: "x" },
        { old: "c", new: "y" },
      ]),
    ).toEqual({
      ok: false,
      code: "matchNotFound",
      index: 1,
    });
  });

  test("an old text found more than once is refused unless replace_all says so", () => {
    expect(applyEdits("a a a", [{ old: "a", new: "b" }])).toEqual({
      ok: false,
      code: "ambiguousMatch",
      index: 0,
      count: 3,
    });
    expect(applyEdits("a a a", [{ old: "a", new: "b", replace_all: true }])).toEqual({
      ok: true,
      body: "b b b",
    });
  });

  test("the new text is written as it is: $ patterns mean nothing", () => {
    expect(applyEdits("price", [{ old: "price", new: "$& and $1 $$" }])).toEqual({
      ok: true,
      body: "$& and $1 $$",
    });
  });

  test("matches don't overlap: they are counted left to right", () => {
    expect(applyEdits("aaa", [{ old: "aa", new: "b" }])).toEqual({ ok: true, body: "ba" });
  });
});
