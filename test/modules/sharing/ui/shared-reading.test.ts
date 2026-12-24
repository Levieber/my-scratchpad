import { describe, expect, test } from "bun:test";

import {
  minutesToRead,
  needsRoom,
  startsWithHeading,
} from "@/modules/sharing/ui/helpers/shared-reading";
import type { SharedNote } from "@/shared/domain/domain";

const note = (body: string, more: Partial<SharedNote> = {}): SharedNote => ({
  title: "A note",
  body,
  updated_at: "2026-01-01T00:00:00.000Z",
  embeds: [],
  stats: [],
  links: [],
  ...more,
});

describe("whether a body brings its own title", () => {
  test("only a first-level heading on its first written line does, so the page never shows two or none", () => {
    expect(startsWithHeading("# Lisbon\n\nText")).toBe(true);
    expect(startsWithHeading("\n\n# Lisbon")).toBe(true);
    for (const body of ["", "Text\n\n# Later", "## Second level", "#tag", "#"])
      expect([body, startsWithHeading(body)]).toEqual([body, false]);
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
