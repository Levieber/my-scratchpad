// Template rendering laws (src/modules/notes/domain/templates.ts): what any template and request make.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { renderTemplate, TEMPLATE_TAG } from "@/modules/notes/domain/templates";

const text = fc
  .array(
    fc.oneof(
      fc.string({ maxLength: 8 }),
      fc.constantFrom("{{date}}", "{{time}}", "{{datetime}}", "{{title}}", "{{other}}", "{{", "}}"),
    ),
    { maxLength: 8 },
  )
  .map((parts) => parts.join(" "));
const tag = fc.oneof(
  fc.constantFrom(TEMPLATE_TAG, "a", "B", "kind:space"),
  fc.string({ maxLength: 5 }),
);

law("renderTemplate: a note made from a template is never a template", {
  statement:
    "For any template and request, renderTemplate gives tags without kind:template, none repeated, and never leaves a {{date}}, {{time}} or {{datetime}} token in the body or title.",
  authority: "src/modules/notes/domain/templates.ts",
  limits:
    "A given body or title is filled too; tokens a person's own text spells inside another (`{{{{date}}}}`) aren't generated.",
  inputs: fc.record({
    title: text,
    body: text,
    tags: fc.array(tag, { maxLength: 5 }),
    given: fc.record({ tags: fc.array(tag, { maxLength: 4 }) }),
  }),
  runs: 300,
  check: ({ title, body, tags, given }) => {
    const made = renderTemplate({ title, body, tags }, "2026-03-02T09:05:00Z", given);
    expect(made.tags).not.toContain(TEMPLATE_TAG);
    expect(new Set(made.tags).size).toBe(made.tags.length);
    expect(made.body + made.title).not.toMatch(/\{\{\s*(date|time|datetime)\s*\}\}/);
  },
});
