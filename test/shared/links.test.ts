import { describe, expect, test } from "bun:test";

import { namesNote, noteLinks, rewriteLinks } from "@/shared/links";

describe("noteLinks", () => {
  test("reads a title, an id, and a link with its own text", () => {
    expect(noteLinks("See [[Launch plan]], [[abc12345]] and [[Spec|the spec]].")).toEqual([
      { target: "Launch plan", text: "Launch plan" },
      { target: "abc12345", text: "abc12345" },
      { target: "Spec", text: "the spec" },
    ]);
  });

  test("leaves out what is code, and what isn't a whole link", () => {
    const body = [
      "`[[inline example]]` and [[real]]",
      "```md",
      "[[fenced example]]",
      "```",
      "[[ ]] [single] [[unclosed",
      "[[across",
      "lines]]",
    ].join("\n");
    expect(noteLinks(body).map((l) => l.target)).toEqual(["real"]);
  });
});

describe("namesNote", () => {
  test("by id, or by title ignoring case and spaces around it", () => {
    const note = { id: "abc12345", title: "Launch Plan" };
    expect(["abc12345", " launch plan ", "LAUNCH PLAN"].map((t) => namesNote(t, note))).toEqual([
      true,
      true,
      true,
    ]);
    expect(namesNote("Launch", note)).toBe(false);
  });
});

describe("rewriteLinks", () => {
  test("rewrites matching links ignoring case and spaces, keeping custom text", () => {
    const body = "See [[Old title]], [[ old TITLE |the plan]], [[Other]] and [[abc12345|old]].";
    expect(rewriteLinks(body, "Old title", "New title")).toBe(
      "See [[New title]], [[New title|the plan]], [[Other]] and [[abc12345|old]].",
    );
  });

  test("leaves inline code and code fences untouched, and writes $ patterns literally", () => {
    const body = [
      "Real [[Old]] and `[[Old]]` and ``[[Old|x]]``.",
      "```md",
      "[[Old]]",
      "```",
      "~~~",
      "[[Old|fenced]]",
      "~~~",
      "Again [[Old|keep $1]].",
    ].join("\n");
    expect(rewriteLinks(body, "Old", "New $& $1")).toBe(
      [
        "Real [[New $& $1]] and `[[Old]]` and ``[[Old|x]]``.",
        "```md",
        "[[Old]]",
        "```",
        "~~~",
        "[[Old|fenced]]",
        "~~~",
        "Again [[New $& $1|keep $1]].",
      ].join("\n"),
    );
  });

  test("is a no-op when from or to is empty, titles match, or to cannot be a link target", () => {
    const body = "See [[Old]] and [[Old|text]].";
    expect(rewriteLinks(body, "", "New")).toBe(body);
    expect(rewriteLinks(body, "Old", "")).toBe(body);
    expect(rewriteLinks(body, "Old", "old")).toBe(body);
    expect(rewriteLinks(body, "Old", "Bad [title]")).toBe(body);
    expect(rewriteLinks(body, "Old", "Bad|title")).toBe(body);
    expect(rewriteLinks(body, "Old", "Line1\nLine2")).toBe(body);
  });
});
