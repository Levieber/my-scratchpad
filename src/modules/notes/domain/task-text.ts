// The text beside a checkbox, kept as text. The Read view and what a visitor is given of a shared note
// (sharing/server/shared-body.ts) read a body through this, so that both see the same blocks in it.
import { DEFINES, fenceLines, inFences, tabsAsSpaces } from "./checklist";

const TASK_LINE = /^(\s*(?:[-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\][ \t]+)(.*)$/;
const ORDERED_START = /^(\d{1,9})([.)])(?=\s|$)/;
const BLOCK_START = /^(?:#{1,6}(?=\s|$)|[-*+](?=\s|$)|([-*_])(?:\s*\1){2,}\s*$|>|`{3,}|~{3,})/;

/**
 * The renderer parses what follows a task's box as blocks, so `- [ ] 1. Title` became a box
 * holding a numbered list. In GFM that text is the item's paragraph: escaping where it would open
 * a block keeps it the text it reads as, beside its box. Lines stay where they were, so the boxes
 * still map to `tasks`; the stored body is never touched.
 */
export function taskTextAsText(body: string, code = inFences(body.split("\n"))) {
  return body
    .split("\n")
    .map((line, i) => {
      const m = code[i] ? null : TASK_LINE.exec(line);
      if (!m) return line;
      const [, box, text] = m as unknown as [string, string, string];
      if (ORDERED_START.test(text)) return box + text.replace(ORDERED_START, "$1\\$2");
      return BLOCK_START.test(text) ? `${box}\\${text}` : line;
    })
    .join("\n");
}

// A character no note is written with, from the range Unicode leaves to programs.
const HIDDEN = "\uE001";
const FENCE = /^ {0,3}(`{3,}|~{3,})([^]*)$/;
const FOOTNOTE = /^ {0,3}\[\^[^\]]+\]:/;
/** How far in a line is for the parser, which counts no other kind of space. */
const spacesBefore = (line: string) => /^ */.exec(line)![0].length;
/** What is before a fence beside a marker, a task's box aside: as far in as the item's text. */
const BEFORE_FENCE = /^(.*?)(?:\[[ xX]\] +)?(?:`{3}|~{3})/;

/**
 * Before it reads lists, the parser takes the definitions of links and footnotes out of the lines.
 * It doesn't see there that a fence opens beside a marker, or that an item ends one it left open.
 * It would take lines like `[a]: b` out of that code, or read no definition below it. So:
 *
 * - A line of code that it would misread starts with a character that `shown` takes out again. A
 *   definition further out than the item's text isn't code that was left open, but one to read.
 * - The closing fence is written further in, which an item leaves room for. Not below a footnote,
 *   which it would then be the text of.
 * - Code that its item ends gets a closing fence, unless a line further out could have ended it.
 *
 * `open` is the fence that the parser has open there.
 */
function hideCode(text: string, kinds: readonly ("open" | "text" | "close" | null)[]) {
  if (text.includes(HIDDEN)) return text;
  const lines = text.split("\n");
  const read: string[] = [];
  let open = "";
  let unseen = false;
  let textAt = 0;
  let inFootnote = false;
  /** Where to write the fence that is missing, and that fence. */
  let missing: { below: number; fence: string } | undefined;
  for (const [i, line] of lines.entries()) {
    const [, fence, info = ""] = FENCE.exec(line) ?? [];
    const kind = kinds[i];
    const indent = line.search(/\S/);
    const belowFootnote = inFootnote;
    inFootnote = !open && (FOOTNOTE.test(line) || (inFootnote && indent >= 4));
    if (kind === "open") {
      const before = BEFORE_FENCE.exec(line)?.[1] ?? "";
      // Beside a marker, or as far in as only an item's text is.
      unseen = !fence && (/\S/.test(before) || before.startsWith("    "));
      textAt = /\S/.test(before) ? before.length : 2;
      if (fence && !open) {
        let end = i + 1;
        let inside = true;
        for (; kinds[end] === "text"; end++)
          inside &&= !lines[end]!.trim() || spacesBefore(lines[end]!) >= indent;
        if (inside && kinds[end] !== "close" && /^ *\S/.test(lines[end] ?? "")) {
          while (!lines[end - 1]!.trim()) end--;
          missing = { below: end - 1, fence: line.slice(0, indent) + fence };
        }
      }
    }
    if (kind === "close" && unseen && !open && fence && !belowFootnote) {
      read.push(`    ${line.trimStart()}`);
      continue;
    }
    const misread = fence || (DEFINES.test(line) && indent >= textAt);
    if (kind === "text" && unseen && !open && misread) {
      read.push(line.replace(/^ */, (space) => space + HIDDEN));
      inFootnote = false;
      continue;
    }
    if (!open) open = fence ?? "";
    else if (fence?.startsWith(open) && !info.trim()) open = "";
    read.push(line);
    if (missing?.below === i) {
      read.push(missing.fence);
      missing = undefined;
      open = "";
    }
  }
  return read.join("\n");
}

/**
 * A body as the page has the parser read it, and what takes out of the result what was only for the
 * parser. What is code is found once, in the body as written: with its tabs turned into spaces, a
 * line of code that keeps one could look like the end of it.
 */
export function asPageReads(saved: string): { text: string; shown: <T>(read: T) => T } {
  // The parser drops a byte order mark, which would count as a column.
  const body = saved.replace(/^\uFEFF/, "");
  const kinds = fenceLines(body.split("\n"));
  const inCode = kinds.map((kind) => kind !== null);
  const written = taskTextAsText(tabsAsSpaces(body), inCode);
  const text = hideCode(written, kinds);
  const hides = text !== written && text.includes(HIDDEN);
  return {
    text,
    shown: (read) =>
      hides ? (JSON.parse(JSON.stringify(read).replaceAll(HIDDEN, "")) as typeof read) : read,
  };
}
