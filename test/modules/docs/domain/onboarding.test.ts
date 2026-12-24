// Which steps of the checklist a write to a note takes.
import { expect, test } from "bun:test";

import { stepsIn } from "@/modules/docs/domain/onboarding";

const note = (body: string, ...tags: string[]) => ({ body, tags });

test.each([
  ["a box ticked", note("- [ ] a"), note("- [x] a"), ["tick", "edit"]],
  ["a box cleared", note("- [x] a"), note("- [ ] a"), ["edit"]],
  ["a box ticked in code", note("```\n- [ ] a\n```"), note("```\n- [x] a\n```"), ["edit"]],
  ["a property changed", note("a", "status:todo"), note("a", "status:done"), ["edit", "tag"]],
  ["a tag removed", note("a", "b", "c"), note("a", "b"), ["edit"]],
  ["a Space made", undefined, note("", "kind:space"), ["edit"]],
  ["a link added", note("[[a]]"), note("[[a]] [[b]]"), ["edit", "link"]],
  ["text around a link", note("[[a]]"), note("[[a]] b"), ["edit"]],
])("%s", (_, before, after, steps) => {
  expect(stepsIn(before, after)).toEqual(steps as ReturnType<typeof stepsIn>);
});
