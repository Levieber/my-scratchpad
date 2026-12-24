import { describe, expect, test } from "bun:test";

import {
  authorNames,
  normalizeAuthor,
  normalizeName,
  originWords,
  normalizeModel,
} from "@/modules/access/domain/author";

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

  test("nor as the server, whose writes are in no list of agents' changes", () => {
    expect(normalizeAuthor("System")).toBe("agent");
  });
});

describe("a client's or caller's name", () => {
  test("is shaped as an author's, and is none rather than a stand-in", () => {
    expect(normalizeName("Claude Code")).toBe("claude-code");
    expect(normalizeName("claude.ai")).toBe("claude-ai");
    for (const name of [undefined, "", "  ", "✨"]) expect(normalizeName(name)).toBeNull();
  });

  test("reads as one line, saying only what is known", () => {
    expect(originWords({ client: "mcp", caller: "claude-code" })).toBe("mcp · claude-code");
    expect(originWords({ client: "pad", caller: "codex-cli", model: "gpt-5.5" })).toBe(
      "pad · codex-cli · gpt-5.5",
    );
    expect(originWords({ client: "pwa", caller: null })).toBe("pwa");
    expect(originWords({ client: null, caller: "cron" })).toBe("cron");
    expect(originWords({ client: null, caller: null })).toBe("");
    // A server from before they were recorded sends neither.
    expect(originWords({})).toBe("");
  });
});

describe("the names an author is searched by", () => {
  test("claude's earlier ones too; anyone else's, their own", () => {
    expect(authorNames("Claude")).toEqual(["claude", "claude-code", "claude-ai"]);
    expect(authorNames("claude-code")).toEqual(["claude-code"]);
    expect(authorNames("constructor")).toEqual(["constructor"]);
  });
});

describe("a model's id", () => {
  test("keeps the punctuation ids have, unlike a name", () => {
    expect(normalizeModel("claude-opus-5-5")).toBe("claude-opus-5-5");
    expect(normalizeModel(" OpenAI/GPT-5.5 ")).toBe("openai/gpt-5.5");
    expect(normalizeModel("llama4:70b")).toBe("llama4:70b");
    expect(normalizeModel("Claude Opus 5.5")).toBe("claude-opus-5.5");
    expect(normalizeModel("m".repeat(200))).toHaveLength(80);
    for (const id of [undefined, "", "  ", "✨"]) expect(normalizeModel(id)).toBeNull();
  });
});
