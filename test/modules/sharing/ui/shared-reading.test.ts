import { describe, expect, test } from "bun:test";

import { deriveTitle } from "@/modules/notes/domain/title";
import { minutesToRead, needsRoom, needsTitle } from "@/modules/sharing/ui/helpers/shared-reading";
import type { SharedNote } from "@/shared/domain/domain";

const note = (body: string, more: Partial<SharedNote> = {}): SharedNote => ({
  title: "A note",
  body,
  updated_at: "2026-01-01T00:00:00.000Z",
  embeds: [],
  stats: [],
  files: [],
  links: [],
  ...more,
});

describe("whether the page writes the note's title", () => {
  test("not above a body that opens with a first-level heading, whatever it says", () => {
    for (const body of ["# Lisbon\n\nText", "\n\n# Lisbon"])
      expect([body, needsTitle(note(body))]).toEqual([body, false]);
  });

  test("not when it only repeats the first line, as a title taken from the body does", () => {
    const long = "A first line longer than a title is ever cut to, which goes on for a while more.";
    for (const body of [
      "Buy milk\n\nAnd eggs.",
      "\n## Buy milk",
      "- [ ] Buy milk",
      long,
      `${long} More.`,
    ])
      expect([body, needsTitle(note(body, { title: deriveTitle(body) }))]).toEqual([body, false]);
  });

  test("above any other body, an empty one too", () => {
    for (const body of ["", "Text\n\n# Later", "## Second level", "#tag"])
      expect([body, needsTitle(note(body))]).toEqual([body, true]);
    expect(needsTitle(note("", { title: "Untitled" }))).toBe(true);
    expect(needsTitle(note("Text", { title: "" }))).toBe(false);
  });
});

describe("minutes to read", () => {
  test("a note always takes at least one, and a longer one rounds up", () => {
    expect(minutesToRead("")).toBe(1);
    expect(minutesToRead("word ".repeat(200))).toBe(1);
    expect(minutesToRead("word ".repeat(201))).toBe(2);
  });

  test("what stands for a component is not prose to read", () => {
    const placeholder = "```pad-shared\nview 0\n```\n";
    expect(minutesToRead(`${"word ".repeat(200)}\n${placeholder.repeat(20)}`)).toBe(1);
  });
});

describe("whether a note needs the wide sheet", () => {
  test("prose reads in the narrow one", () => {
    expect(needsRoom(note("# Title\n\nA | b, and a rule:\n\n---\n"))).toBe(false);
  });

  test("a table written in the note, or one a component shows, takes the wide one", () => {
    expect(needsRoom(note("| a | b |\n| --- | :-: |\n| 1 | 2 |"))).toBe(true);
    expect(
      needsRoom(note("", { embeds: [{ ref: 0, layout: null, options: {}, notes: [] }] })),
    ).toBe(true);
    expect(needsRoom(note("", { histories: [{ ref: 0, label: null, rows: null }] }))).toBe(true);
  });

  test("a table shown as code is code", () => {
    expect(needsRoom(note("```\n| a | b |\n| --- | --- |\n```"))).toBe(false);
  });
});
