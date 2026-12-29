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
/** What is before a fence beside a marker, a task's box aside: as far in as the item's text. */
const BEFORE_FENCE = /^(.*?)(?:\[[ xX]\] +)?(?:`{3}|~{3})/;

/**
 * Before it reads lists, the parser takes the definitions of links and footnotes out of the lines,
 * and doesn't see a fence open beside a marker. It would take lines like `[a]: b` out of that code,
 * and its closing fence for one that opens and hides every definition below. So those lines start
 * with a character that `shown` takes out of what was read, and the closing fence is written
 * further in, which an item leaves room for. `open` is the fence that the parser has open there: one
 * that an item above left open hides the lines by itself, and ends for it at the next fence. A
 * definition further out than the item's text isn't code that was left open, but one to read.
 */
function hideCode(text: string, kinds: readonly ("open" | "text" | "close" | null)[]) {
  if (text.includes(HIDDEN)) return text;
  let open = "";
  let besideMarker = false;
  let textAt = 0;
  return text
    .split("\n")
    .map((line, i) => {
      const [, fence, info = ""] = FENCE.exec(line) ?? [];
      const kind = kinds[i];
      if (kind === "open") {
        besideMarker = !fence;
        textAt = BEFORE_FENCE.exec(line)?.[1]!.length ?? 0;
      } else if (
        kind &&
        besideMarker &&
        !open &&
        (fence || (DEFINES.test(line) && line.search(/\S/) >= textAt))
      )
        return kind === "close"
          ? `    ${line.trimStart()}`
          : line.replace(/^ */, (space) => space + HIDDEN);
      if (!open) open = fence ?? "";
      else if (fence?.startsWith(open) && !info.trim()) open = "";
      return line;
    })
    .join("\n");
}

/**
 * A body as the page has the parser read it, and what takes out of the result what was only for the
 * parser. What is code is found once, in the body as written: with its tabs turned into spaces, a
 * line of code that keeps one could look like the end of it.
 */
export function asPageReads(body: string): { text: string; shown: <T>(read: T) => T } {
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
