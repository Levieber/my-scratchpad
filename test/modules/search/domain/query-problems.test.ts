import { expect, test } from "bun:test";

import { queryProblems } from "@/modules/search/domain/query-problems";

test("a search that reads, or is still being typed, has nothing wrong with it", () => {
  for (const q of [
    "",
    "milk bread",
    'in:"Two words" #buy',
    "#due<today -#due>=2026-12-20",
    "#amount<0|#urgent #amount>=brl-100",
    "#abs(amount)>=100",
    "#date:this-week #status:* #a|#b",
    // Half typed.
    "#",
    "-",
    "#due<",
    "#abs(amount)>=",
    "author:",
    "#a|",
    // Text and tags that only look like one.
    "https://example.com note:this 10:30",
    "#v1=>2 #a->b #seat:last-minute",
    "#never-used:yet author:nobody",
    "kind:reference -kind:note",
  ])
    expect({ q, problems: queryProblems(q) }).toEqual({ q, problems: [] });
});

test("each mistake is told where it is, in an excluded one and in a group too", () => {
  expect(
    queryProblems("ok -#due<soon #a|#abs(amount)>=today modl:gpt").map(({ code, position }) => [
      code,
      position,
    ]),
  ).toEqual([
    ["searchCondition", 4],
    ["searchCondition", 15],
    ["searchOperator", 38],
  ]);
});

test("a very long word is said back short", () => {
  expect(queryProblems(`#due<${"x".repeat(5000)}`)[0]!.message.length).toBeLessThan(300);
});
