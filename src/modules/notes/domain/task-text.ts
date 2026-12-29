// The text beside a checkbox, kept as text. The Read view and what a visitor is given of a shared note
// (sharing/server/shared-body.ts) read a body through this, so that both see the same blocks in it.
import { DEFINES, fenceLines, frontMatterLines, inFences, tabsAsSpaces } from "./checklist";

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
/** The line below the head of a table. */
const TABLE_RULE = /^[\s|:]*-[\s|:-]*$/;
/** How far in a line is for the parser, which counts no other kind of space. */
const spacesBefore = (line: string) => /^ */.exec(line)![0].length;
/** What is before a fence beside a marker, a task's box aside: as far in as the item's text. */
const BEFORE_FENCE = /^(.*?)(?:\[[ xX]\] +)?(?:`{3}|~{3})/;

/**
 * Before it reads lists, the parser takes the definitions of links and footnotes out of the lines.
 * It doesn't see there that a fence opens beside a marker, or that an item ends one it left open.
 * It would take lines like `[a]: b` out of that code, or read no definition below it
 * (https://github.com/TanStack/markdown/issues/60). So:
 *
 * - A line of code that it would misread starts with a character that `shown` takes out again.
 * - The closing fence is written further in, which an item leaves room for.
 * - Code that its item ends gets a closing fence.
 *
 * A definition further out than the code is one to read, and a table there ends the item: from
 * there on, the code is left as written. `open` is the fence that the parser has open there.
 */
function hideCode(text: string, kinds: readonly ("open" | "text" | "close" | null)[]) {
  if (text.includes(HIDDEN)) return text;
  const lines = text.split("\n");
  const front = frontMatterLines(lines);
  const read = lines.slice(0, front);
  let open = "";
  let unseen = false;
  let textAt = 0;
  /** Where to write the fence that is missing, and that fence. */
  let missing: { below: number; fence: string } | undefined;
  /** The last line with text. */
  let above = "";
  const endsCode = (i: number) => {
    const line = lines[i]!;
    if (!line.trim() || spacesBefore(line) >= textAt) return false;
    return DEFINES.test(line) || (line.includes("|") && TABLE_RULE.test(lines[i + 1] ?? ""));
  };
  for (const [i, line] of lines.entries()) {
    if (i < front) continue;
    const [, fence, info = ""] = FENCE.exec(line) ?? [];
    const kind = kinds[i];
    const lineAbove = above;
    if (line.trim()) above = line;
    if (kind === "open") {
      const before = BEFORE_FENCE.exec(line)?.[1] ?? "";
      const besideMarker = /\S/.test(before);
      // Without one, it is as far in as only an item's text is.
      unseen = !fence && (besideMarker || before.startsWith("    "));
      textAt = besideMarker ? before.length : Math.min(before.length, 2);
      if (fence && !open && !lineAbove.includes("|")) {
        let end = i + 1;
        while (kinds[end] === "text" && !endsCode(end)) end++;
        const isLeft = kinds[end] !== "text" && kinds[end] !== "close";
        if (isLeft && /^ *\S/.test(lines[end] ?? "")) {
          while (!lines[end - 1]!.trim()) end--;
          missing = { below: end - 1, fence: line.slice(0, line.indexOf(fence)) + fence };
        }
      }
    } else if (kind && endsCode(i)) unseen = false;
    if (kind && kind !== "open" && unseen && !open && (fence || DEFINES.test(line))) {
      read.push(
        kind === "close"
          ? `    ${line.trimStart()}`
          : line.replace(/^ */, (space) => space + HIDDEN),
      );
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
