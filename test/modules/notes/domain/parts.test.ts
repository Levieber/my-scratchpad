import { describe, expect, test } from "bun:test";

import { MAX_OUTLINE_SECTIONS, outlineOf, partOf } from "@/modules/notes/domain/parts";

const names = (body: string) => outlineOf(body).sections.map(({ name }) => name);
const text = (lines: readonly string[]) => lines.join("\n");
/** What was asked for, or the rule that refused it. */
const read = (body: string, asked: Parameters<typeof partOf>[1]) => {
  const found = partOf(body, asked);
  return "refused" in found ? found.refused.rule : found.part;
};

describe("the outline of a note", () => {
  test("a section goes to the next heading of its level or above, and holds the deeper ones", () => {
    const body = text(["intro", "# A", "one", "## B", "two", "# C"]);
    expect(outlineOf(body)).toEqual({
      lines: 6,
      chars: body.length,
      sections: [
        { name: "A", level: 1, from_line: 2, to_line: 5, chars: "# A\none\n## B\ntwo".length },
        { name: "B", level: 2, from_line: 4, to_line: 5, chars: "## B\ntwo".length },
        { name: "C", level: 1, from_line: 6, to_line: 6, chars: 3 },
      ],
    });
  });

  test("only what the Read view shows as a heading is one: not code, a tag, or four spaces in", () => {
    expect(
      names(
        text(["```sh", "# comment", "```", "#tag", "    # code", "   ## Real ##", "# C#", "#"]),
      ),
    ).toEqual(["Real", "C#"]);
    expect(names("~~~\n```\n# still code\n~~~\n# After\r\n## Next\r\n")).toEqual(["After", "Next"]);
  });

  test("a # in a step of a list is not one, so the section around it isn't cut short", () => {
    const body = text(["## Setup", "1. install", "   # as root", "2. run", "## End"]);
    expect(names(body)).toEqual(["Setup", "End"]);
    expect(read(body, { section: "Setup" })).toEndWith("2. run");
  });

  test("backticks written far in open no code, so what follows is still found, at its own line", () => {
    const body = text([
      "---",
      "a: b",
      "---",
      "[x]: https://example.com",
      "    ```",
      "",
      "## Usage",
    ]);
    expect(outlineOf(body).sections).toMatchObject([{ name: "Usage", from_line: 7 }]);
  });

  test("a repeated heading is named by as much of its path as tells it apart, and any end of the path that is its alone reads it", () => {
    const body = text(["# Log", "## May", "### Tasks", "a", "## June", "### Tasks", "b"]);
    expect(names(body)).toEqual(["Log", "May", "May > Tasks", "June", "June > Tasks"]);
    for (const section of ["June > Tasks", "log > june > tasks"])
      expect(read(body, { section })).toBe("### Tasks\nb");
    expect(read(body, { section: "Tasks" })).toBe("sectionRepeated");
  });

  test("one whose whole path repeats is named by a number from the first", () => {
    // The bare name would be read as the first of them, by an agent that never learns of the second.
    const body = text(["# Log", "a", "# log", "b", "# Log (1)"]);
    expect(names(body)).toEqual(["Log (2)", "log (3)", "Log (1)"]);
    expect(read(body, { section: "Log" })).toBe("sectionRepeated");
    expect(read(body, { section: "LOG (3)" })).toBe("# log\nb");
  });

  test("a paragraph written as a heading doesn't fill it, and is still found by its name", () => {
    const body = `# ${"word ".repeat(5000)}\nrest\n# ${"word ".repeat(5000)}`;
    const [first] = outlineOf(body).sections;
    expect(first!.name.length).toBeLessThan(150);
    expect(read(body, { section: first!.name })).toEndWith("\nrest");
    const long = `Decision ${"on a long matter ".repeat(12)}`;
    expect(read(`# ${long}\nyes`, { section: long })).toEndWith("\nyes");
  });

  test("past its limit the deepest levels go first, so it still covers the note, and it says how many", () => {
    const days = Array.from({ length: MAX_OUTLINE_SECTIONS }, (_, i) => `# Day ${i}\n## Notes`);
    const { sections, left_out } = outlineOf(text(days));
    expect(sections).toHaveLength(MAX_OUTLINE_SECTIONS);
    expect(sections.at(-1)!.name).toBe(`Day ${MAX_OUTLINE_SECTIONS - 1}`);
    expect(left_out).toEqual({ sections: MAX_OUTLINE_SECTIONS });
    const flat = outlineOf(text([...days, "# One more"]));
    expect(flat.sections).toHaveLength(MAX_OUTLINE_SECTIONS);
    expect(flat.left_out).toEqual({ sections: MAX_OUTLINE_SECTIONS + 1 });
    expect(outlineOf("# One").left_out).toBeUndefined();
    // One title over them all would otherwise be all it lists.
    const titled = outlineOf(text(["# Log", ...days.map((_, i) => `## ${i}`), "## last"]));
    expect(titled.sections).toHaveLength(MAX_OUTLINE_SECTIONS);
    expect(titled.sections[1]!.name).toBe("0");
    expect(titled.left_out).toEqual({ sections: 2 });
  });

  test("a note with none has its size, to read it by lines", () => {
    expect(outlineOf("a\nb")).toEqual({ lines: 2, chars: 3, sections: [] });
  });

  test("a comment in code indented with a tab, or a heading in a list, isn't a section", () => {
    expect(names("- a\n\n\t```sh\n\t# install\n  # setup\n\t```\n\n# Real")).toEqual(["Real"]);
    expect(names("- a\n\t- b\n  # In the list\n\n# Real")).toEqual(["Real"]);
  });
});

describe("a part of a note", () => {
  const body = text(["# Plan", "one", "## Steps", "two", "three", "# End"]);

  test("a section by its name in any case, with its marks, or by a heading only it has", () => {
    for (const section of ["Steps", " steps ", "## Steps"])
      expect(partOf(body, { section })).toEqual({
        section: "Steps",
        from_line: 3,
        to_line: 5,
        note_lines: 6,
        part: "## Steps\ntwo\nthree",
      });
    expect(read(body, { section: "Stepz" })).toBe("sectionMissing");
    expect(read("## of users\na\n## # of users\nb", { section: "# of users" })).toEndWith("\nb");
  });

  test("lines: one, a range, to the end, and a range that ends past it", () => {
    expect(read(body, { lines: "2" })).toBe("one");
    expect(read(body, { lines: "2-3" })).toBe("one\n## Steps");
    expect(read(body, { lines: "5-" })).toBe("three\n# End");
    expect(read(body, { lines: "6-900" })).toBe("# End");
    for (const lines of ["0", "3-2", "-3", "a", "1,2", "1-2-3"])
      expect([lines, read(body, { lines })]).toEqual([lines, "linesParam"]);
    expect(read(body, { lines: "7-" })).toBe("linesPastEnd");
    expect(read(body, { lines: "2", section: "Plan" })).toBe("sectionOrLines");
  });

  test("cut after a line, it says what is missing and where to go on, and which lines it has", () => {
    const cut = partOf(body, { section: "Steps", max_chars: 14 });
    expect(cut).toMatchObject({
      part: "## Steps\ntwo\n",
      from_line: 3,
      to_line: 4,
      left_out: { chars: 5, from_char: 14 },
    });
    expect(partOf(body, { section: "Steps", max_chars: 14, from_char: 14 })).toEqual({
      section: "Steps",
      from_line: 5,
      to_line: 5,
      note_lines: 6,
      part: "three",
    });
    expect(read(body, { section: "Steps", from_char: 19 })).toBe("charPastEnd");
  });

  test("a line longer than the most is read in parts too, and no character is split", () => {
    expect(partOf("ab😀cd", { max_chars: 3 })).toMatchObject({
      part: "ab",
      left_out: { chars: 4, from_char: 3 },
    });
    expect(partOf("😀cd", { max_chars: 1 })).toMatchObject({ part: "😀" });
  });

  test("an empty note is read, not refused", () => {
    expect(partOf("", {})).toEqual({ from_line: 1, to_line: 1, note_lines: 1, part: "" });
  });
});
