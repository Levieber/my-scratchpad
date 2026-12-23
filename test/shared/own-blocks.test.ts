import { expect, test } from "bun:test";

import { withOwnBlocks } from "@/shared/components";

const fence = (lang: string, ...lines: string[]) => ["```" + lang, ...lines, "```"].join("\n");

test("a form and an input come back in their own places, past blocks that stay hidden", () => {
  const form = fence("pad-form", "[[field]]", 'name = "what"', 'type = "text"');
  const input = fence("pad-input", 'name = "rate"', 'kind = "number"', 'value = "5"');
  const broken = fence("pad-stat", 'label = "No search"');
  const stat = fence("pad-stat", 'label = "A"', 'query = "#a"');
  const hidden = fence("pad-shared", "hidden");
  const shown = fence("pad-shared", "stat 0");
  expect(
    withOwnBlocks(
      [hidden, "text", hidden, shown, hidden].join("\n"),
      [broken, "text", form, stat, input].join("\n"),
    ),
  ).toBe([hidden, "text", form, shown, input].join("\n"));
});
