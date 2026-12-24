import { describe, expect, test } from "bun:test";

import { insertNoteLink, linkQuery, pickLink } from "@/modules/editor/ui/helpers/link-edit";
import {
  continueList,
  indent,
  link,
  setLines,
  tabIndents,
  type TextSel,
  unindent,
  wrap,
} from "@/modules/editor/ui/helpers/text-edit";

/** A selection written inline: `[` and `]` mark it, `|` a cursor. */
const sel = (marked: string): TextSel => {
  const cursor = marked.indexOf("|");
  if (cursor !== -1) return { value: marked.replace("|", ""), start: cursor, end: cursor };
  const start = marked.indexOf("[");
  const end = marked.indexOf("]") - 1;
  return { value: marked.replace("[", "").replace("]", ""), start, end };
};

/** The other way round, to read a result. */
const show = ({ value, start, end }: TextSel) =>
  start === end
    ? `${value.slice(0, start)}|${value.slice(start)}`
    : `${value.slice(0, start)}[${value.slice(start, end)}]${value.slice(end)}`;

describe("wrap", () => {
  test("puts the marks around the selection and keeps it selected", () => {
    expect(show(wrap(sel("a [word] b"), "**"))).toBe("a **[word]** b");
  });

  test("takes them off again, from inside or around", () => {
    expect(show(wrap(sel("a **[word]** b"), "**"))).toBe("a [word] b");
    expect(show(wrap(sel("a [**word**] b"), "**"))).toBe("a [word] b");
  });

  test("with nothing selected, the pair with the cursor between", () => {
    expect(show(wrap(sel("a |b"), "_"))).toBe("a _|_b");
  });
});

describe("link", () => {
  test("the selection becomes the text, with `url` selected to type over", () => {
    expect(show(link(sel("see [docs] now")))).toBe("see [docs]([url]) now");
  });

  test("a selected address becomes the target, the cursor where the text goes", () => {
    expect(show(link(sel("[https://x.com]")))).toBe("[|](https://x.com)");
  });
});

describe("setLines", () => {
  test("makes the lines a checklist, replacing bullets and keeping indents", () => {
    expect(setLines(sel("[a\n- b\n  c]"), "task").value).toBe("- [ ] a\n- [ ] b\n  - [ ] c");
  });

  test("turns them back into plain lines when they already are", () => {
    const tasks = "- [ ] a\n- [x] b";
    expect(setLines({ value: tasks, start: 0, end: tasks.length }, "task").value).toBe("a\nb");
    expect(setLines(sel("## Ti|tle"), "heading").value).toBe("Title");
  });

  test("a heading in place of a list item, and the cursor stays on its word", () => {
    expect(show(setLines(sel("- Ti|tle"), "heading"))).toBe("## Ti|tle");
    expect(show(setLines(sel("Ti|tle"), "bullet"))).toBe("- Ti|tle");
  });

  test("touches only the lines the selection is on", () => {
    expect(setLines(sel("one\n[two]\nthree"), "bullet").value).toBe("one\n- two\nthree");
  });
});

describe("continueList", () => {
  test("Enter in an item starts the next one, a task if it was one", () => {
    expect(show(continueList(sel("- [x] done|"))!)).toBe("- [x] done\n- [ ] |");
    expect(show(continueList(sel("  * item|\nafter"))!)).toBe("  * item\n  * |\nafter");
  });

  test("numbers the next item", () => {
    expect(show(continueList(sel("1. one|"))!)).toBe("1. one\n2. |");
  });

  test("splits an item where the cursor is", () => {
    expect(show(continueList(sel("- ab|cd"))!)).toBe("- ab\n- |cd");
  });

  test("Enter on an empty item ends the list", () => {
    expect(show(continueList(sel("- a\n- [ ] |"))!)).toBe("- a\n|");
    expect(show(continueList(sel("- a\n- |\nnext"))!)).toBe("- a\n|\nnext");
  });

  test("outside a list, before its marker, or with a selection, Enter is left alone", () => {
    expect(continueList(sel("plain|"))).toBeNull();
    expect(continueList(sel("|- item"))).toBeNull();
    expect(continueList(sel("- [it]em"))).toBeNull();
  });
});

describe("link picking", () => {
  test("a `[[` before the cursor is a link being written", () => {
    expect(linkQuery({ value: "See [[lau", start: 9, end: 9 })).toEqual({ from: 4, query: "lau" });
    expect(linkQuery({ value: "See [[a]] x", start: 11, end: 11 })).toBeNull();
    expect(linkQuery({ value: "See [[lau", start: 5, end: 9 })).toBeNull();
  });

  test("a `[[` in a code block is code, and a link after the block is still one", () => {
    const code = "```pad-form\n[[fie";
    expect(linkQuery({ value: code, start: code.length, end: code.length })).toBeNull();
    const closed = "```pad-form\n[[field]]\n```\nSee [[lau";
    expect(linkQuery({ value: closed, start: closed.length, end: closed.length })).toEqual({
      from: closed.length - 5,
      query: "lau",
    });
  });

  test("picking replaces it, and a closing `]]` already there", () => {
    expect(pickLink({ value: "See [[lau]] now", start: 9, end: 9 }, 4, "[[n1|Launch]]")).toEqual({
      value: "See [[n1|Launch]] now",
      start: 17,
      end: 17,
    });
  });

  test("insertNoteLink replaces an open `[[` query, a selection, or inserts at the cursor", () => {
    expect(insertNoteLink(sel("See [[lau| now"), "[[n1|Launch]]")).toEqual({
      value: "See [[n1|Launch]] now",
      start: 17,
      end: 17,
    });
    expect(insertNoteLink(sel("See |now"), "[[n1|Launch]]")).toEqual({
      value: "See [[n1|Launch]]now",
      start: 17,
      end: 17,
    });
    expect(insertNoteLink(sel("See [old text] now"), "[[n1|Launch]]")).toEqual({
      value: "See [[n1|Launch]] now",
      start: 17,
      end: 17,
    });
  });
});

describe("indent", () => {
  test("adds two spaces to the cursor's line, the cursor staying on its character", () => {
    expect(show(indent(sel("a\n- b|c\nd")))).toBe("a\n  - b|c\nd");
    expect(show(indent(sel("|- a")))).toBe("  |- a");
    expect(show(indent(sel("|")))).toBe("  |");
  });

  test("indents every line the selection touches", () => {
    expect(show(indent(sel("- a[a\n- b]b\n- c")))).toBe("  - a[a\n  - b]b\n- c");
  });

  test("leaves out the line a selection only reaches the start of", () => {
    expect(show(indent(sel("[- a\n]- b")))).toBe("  [- a\n]- b");
  });

  test("a first line that is empty is still a line", () => {
    expect(show(indent(sel("|\n- a")))).toBe("  |\n- a");
  });
});

describe("unindent", () => {
  test("takes up to two spaces, or one tab, from each line touched", () => {
    expect(unindent(sel("[    a\n b\n\tc\nd]")).value).toBe("  a\nb\nc\nd");
  });

  test("keeps the cursor on its character, or at the line's start when it was in the indent", () => {
    expect(show(unindent(sel("x\n  - a|b")))).toBe("x\n- a|b");
    expect(show(unindent(sel("x\n | - a")))).toBe("x\n|- a");
  });

  test("changes nothing on a line with no indent", () => {
    expect(show(unindent(sel("- a|")))).toBe("- a|");
  });
});

describe("tabIndents", () => {
  test("on a list item: a bullet, a number or a task", () => {
    for (const marked of ["- a|", "* a|", "  + a|", "1. a|", "2) a|", "- [ ] a|", "- |", "- [a]"])
      expect(tabIndents(sel(marked))).toBe(true);
  });

  test("with a selection over more than one line", () => {
    expect(tabIndents(sel("[a\nb]"))).toBe(true);
  });

  test("not with a selection that only reaches the next line's start", () => {
    expect(tabIndents(sel("[a\n]b"))).toBe(false);
  });

  test("not on a thematic break, which only looks like a list item", () => {
    for (const marked of ["- - -|", "* * *|"]) expect(tabIndents(sel(marked))).toBe(false);
  });

  test("not on a plain line, where Tab moves on", () => {
    for (const marked of ["a|", "|", "-a|", "---|", "# a|", "[word]", "- a\nplain|"])
      expect(tabIndents(sel(marked))).toBe(false);
  });
});

describe("indenting numbered lists", () => {
  test("nests under the item above, at its text, restarting at 1", () => {
    expect(show(indent(sel("1. one\n2. two|")))).toBe("1. one\n   1. two|");
    expect(show(indent(sel("10. one\n11. two|")))).toBe("10. one\n    1. two|");
    expect(show(indent(sel("1) one\n- tw|o")))).toBe("1) one\n   - tw|o");
  });

  test("goes on from the numbers already nested there", () => {
    expect(indent(sel("1. a\n   1. b\n2. c|")).value).toBe("1. a\n   1. b\n   2. c");
    expect(indent(sel("1. a\n[2. b\n3. c]")).value).toBe("1. a\n   1. b\n   2. c");
  });

  test("moves what is selected together, deeper items keeping their numbers", () => {
    expect(indent(sel("1. a\n[2. b\n   1. c]")).value).toBe("1. a\n   1. b\n      1. c");
  });

  test("the first item of a list has nothing to nest under: two spaces, same number", () => {
    expect(show(indent(sel("3. a|")))).toBe("  3. a|");
  });

  test("unindents back to the parent's level, numbered after it", () => {
    expect(show(unindent(sel("1. one\n   1. two|")))).toBe("1. one\n2. two|");
    expect(show(unindent(sel("10. one\n    1. tw|o")))).toBe("10. one\n11. tw|o");
    expect(show(unindent(sel("1. one\n   - two|")))).toBe("1. one\n- two|");
  });
});

describe("unindent on a line with no indent", () => {
  test("leaves its number as written", () => {
    for (const marked of ["1. a\n1. b|", "1. x\n5. y|"])
      expect(show(unindent(sel(marked)))).toBe(marked);
  });
});

describe("in a code fence", () => {
  test("Tab on a line that looks like a list item moves focus", () => {
    expect(tabIndents(sel("```\n- a|\n```"))).toBe(false);
    expect(tabIndents(sel("```\n- a\n```\n- b|"))).toBe(true);
  });

  test("indenting keeps numbers, and two spaces", () => {
    expect(indent(sel("```\n1. a\n2. b|\n```")).value).toBe("```\n1. a\n  2. b\n```");
    expect(unindent(sel("```\n1. a\n  5. b|\n```")).value).toBe("```\n1. a\n5. b\n```");
  });

  test("a list after a fence doesn't count the items inside it", () => {
    expect(indent(sel("1. a\n```\n   1. x\n```\n2. b|")).value).toBe(
      "1. a\n```\n   1. x\n```\n   1. b",
    );
  });
});
