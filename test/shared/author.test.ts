import { describe, expect, test } from "bun:test";

import { normalizeAuthor } from "@/shared/author";

describe("normalizeAuthor", () => {
  test("lowercases and turns each run of other characters into one dash", () => {
    expect(normalizeAuthor("claude-code")).toBe("claude-code");
    expect(normalizeAuthor("Codex CLI")).toBe("codex-cli");
    expect(normalizeAuthor("Claude")).toBe("claude");
    expect(normalizeAuthor("  Gemini__CLI (v2.1) ")).toBe("gemini-cli-v2-1");
    expect(normalizeAuthor("Cursor™ / Agent")).toBe("cursor-agent");
  });

  test("keeps at most 40 characters, with no dash left at the end", () => {
    expect(normalizeAuthor("a".repeat(50))).toBe("a".repeat(40));
    expect(normalizeAuthor(`${"a".repeat(39)} b`)).toBe("a".repeat(39));
  });

  test("no name, nothing left, or unknown is agent", () => {
    for (const name of [undefined, "", "   ", "---", "✨", "unknown", "Unknown"])
      expect([name, normalizeAuthor(name)]).toEqual([name, "agent"]);
  });

  test("a client can't pass itself off as the person", () => {
    expect(normalizeAuthor("Human")).toBe("agent");
  });
});
