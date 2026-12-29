// The text beside a checkbox, kept as text. The Read view and what a visitor is given of a shared note
// (sharing/server/shared-body.ts) read a body through this, so that both see the same blocks in it.
import { inFences, tabsAsSpaces } from "./checklist";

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

/**
 * A body as the page has the parser read it. What is code is found once, in the body as written:
 * with its tabs turned into spaces, a line of code that keeps one could look like the end of it.
 */
export const asPageReads = (body: string) =>
  taskTextAsText(tabsAsSpaces(body), inFences(body.split("\n")));
