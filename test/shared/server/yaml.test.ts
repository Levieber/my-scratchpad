import { describe, expect, test } from "bun:test";

import { parseYaml, readFrontmatter } from "@/shared/server/yaml";

const page = (head: string) => `---\n${head}\n---\n\n# Hello\n`;

describe("readFrontmatter", () => {
  test("gives the fields as text, and what is after them as it was written", () => {
    expect(readFrontmatter(page("title: Hello\nsummary: A page, with a comma"))).toEqual({
      fields: { title: "Hello", summary: "A page, with a comma" },
      body: "\n# Hello\n",
    });
    expect(readFrontmatter(page("title: Hello").replaceAll("\n", "\r\n")).fields).toEqual({
      title: "Hello",
    });
    expect(readFrontmatter(page("title:")).fields).toEqual({ title: "" });
  });

  // YAML's own readings, which would pass for what was written.
  test.each(["060e48141255", "123456789012", "true", "2026", "[a, b]", "{ a: b }"])(
    "refuses %s without quotes, since YAML doesn't read it as text",
    (value) => {
      expect(() => readFrontmatter(page(`english: ${value}`))).toThrow('"english" isn\'t text');
      expect(readFrontmatter(page(`english: "${value}"`)).fields).toEqual({ english: value });
    },
  );

  test("refuses text that YAML would cut at a #, and takes it in quotes", () => {
    expect(() => readFrontmatter(page("summary: Tags #todo and more"))).toThrow('"summary" is cut');
    expect(readFrontmatter(page('summary: "Tags #todo and more"')).fields).toEqual({
      summary: "Tags #todo and more",
    });
    expect(readFrontmatter(page("summary: Issue#1")).fields).toEqual({ summary: "Issue#1" });
  });

  test("refuses a file without fields, rather than give an empty page", () => {
    expect(() => readFrontmatter("# Hello\n")).toThrow("no fields");
    expect(() => readFrontmatter(page("just words"))).toThrow("no fields");
  });
});

test("parseYaml reads a document as it is", () => {
  expect(parseYaml("on:\n  push:\n    branches: [main]\n")).toEqual({
    on: { push: { branches: ["main"] } },
  });
});
