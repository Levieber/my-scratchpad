// Markdown task lists (`- [ ] item`), read out of note bodies. Pure, so storage and clients share it.
import { hasRole } from "@/modules/access/domain/roles";

const BOX = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\](?:\s+(.*))?$/;

// A fence opens with three or more backticks or tildes (a backtick fence's info string has no
// backtick) and closes on the same character, at least as many, with nothing after them.
const OPEN = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;

const MARKER = /^\s*(?:[-*+]|(\d{1,9})[.)])(?:[ \t]+|$)/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const STARTS_BLOCK = /^\s*(?:`{3}|~{3}|#{1,6}(?:\s|$)|>)/;
const FOOTNOTE = /^ {0,3}\[\^[^\]]+\]:/;
/** The column a footnote's lines after its first start at. */
const FOOTNOTE_TEXT = 4;
/** Most items read from one line (`- - a` is two): as deep as the Read view goes. */
const MAX_NESTED = 64;

export type Task = { /** 0-based line in the body. */ line: number; done: boolean };

/**
 * Each checkbox item outside code fences, in order. An example in a fence isn't a task, and
 * neither is an empty `- [ ]` placeholder (templates leave one to type into). The PWA's Read view
 * maps its Nth rendered checkbox to the Nth of these, so this is what a tick edits, and a fence
 * has to close where the renderer closes it: a shorter fence inside a longer one is only text.
 */
export function tasks(body: string): Task[] {
  const found: Task[] = [];
  const fences = fenceWalker();
  for (const [line, text] of body.split("\n").entries()) {
    if (fences.isCode(text)) continue;
    const m = BOX.exec(text);
    if (m && (m[2] ?? "").trim()) found.push({ line, done: m[1] !== " " });
  }
  return found;
}

/** The column `text` ends at, with a tab reaching the next multiple of four. */
function columnOf(text: string): number {
  let column = 0;
  for (const char of text) column += char === "\t" ? 4 - (column % 4) : 1;
  return column;
}

/** A list item around a line: the columns its marker and its text start at. */
type Item = { from: number; to: number };

/** The items that a line opens, and what is left of it after their markers. */
function opensItems(text: string, isItem: (from: number, number: string | undefined) => boolean) {
  const items: Item[] = [];
  let rest = text;
  let from = columnOf(/^\s*/.exec(text)![0]);
  while (items.length < MAX_NESTED && !RULE.test(rest)) {
    const marker = MARKER.exec(rest);
    if (!marker || (!items.length && !isItem(from, marker[1]))) break;
    rest = rest.slice(marker[0].length);
    const to = columnOf(text.slice(0, text.length - rest.length));
    // A marker alone has its text one space after it, on the lines below.
    items.push({ from, to: /\s$/.test(marker[0]) ? to : to + 1 });
    from = to;
  }
  return { items, rest };
}

/**
 * Follows lines through code fences: `isCode` says whether a line is a fence or inside one. A
 * fence is indented by three spaces at most, counted from the text of the list item or footnote it
 * is in. Further in, its backticks are only text, and taking them for a fence hides every task
 * below. It ends with that item, even when nothing closes it.
 */
function fenceWalker() {
  let fence: string | null = null;
  /** The items around the line, outermost first. */
  let around: Item[] = [];
  let inFootnote = false;
  let afterBlank = true;
  /** Whether the line above is text or code, which a line can go on with. */
  let goesOn = false;
  let opened = -1;
  let line = -1;
  const textColumn = (depth = 1) => around.at(-depth)?.to ?? 0;
  const leaveFootnote = () => {
    if (!inFootnote) return;
    inFootnote = false;
    around = [];
    fence = null;
  };
  // Right below text or code only a list's first number starts one: "in\n2024. Then" is text.
  const isItem = (from: number, number: string | undefined) =>
    !goesOn ||
    number === undefined ||
    Number(number) === 1 ||
    around.some((item) => item.from === from);
  return {
    isCode(raw: string) {
      line++;
      const text = raw.replace(/\r$/, "");
      const space = /^\s*/.exec(text)![0];
      if (space.length === text.length) {
        leaveFootnote();
        afterBlank = true;
        goesOn = false;
        return fence !== null;
      }
      const column = columnOf(space);
      if (column < FOOTNOTE_TEXT) leaveFootnote();
      const { items, rest } = opensItems(text, isItem);
      const starts = STARTS_BLOCK.test(text) || RULE.test(text);
      while (column < textColumn()) {
        // Plain text right below an item goes on with it, however little it is indented.
        if (!afterBlank && !items.length && !(starts && column - textColumn(2) < 4)) break;
        around.pop();
        fence = null;
      }
      afterBlank = false;
      if (fence) {
        const close = /^\s*(`{3,}|~{3,})\s*$/.exec(text)?.[1];
        const closes = close && close[0] === fence[0] && close.length >= fence.length;
        if (closes && column - textColumn() < 4) fence = null;
        goesOn = fence !== null;
        return true;
      }
      if (FOOTNOTE.test(text)) {
        inFootnote = true;
        around = [{ from: 0, to: FOOTNOTE_TEXT }];
      }
      const mayOpen = items.length > 0 || column - textColumn() < 4;
      around.push(...items);
      fence = mayOpen ? (OPEN.exec(rest)?.[1] ?? null) : null;
      if (fence) opened = line;
      goesOn = fence !== null || (!(starts && mayOpen) && rest !== "");
      return fence !== null;
    },
    /** The line the fence still open after the last line opened on, if one is. */
    unclosed: () => (fence ? opened : null),
  };
}

/** Whether each of `lines` is a fence or inside one. */
export function inFences(lines: readonly string[]): boolean[] {
  const fences = fenceWalker();
  return lines.map((text) => fences.isCode(text));
}

/** Where a code fence that `lines` leave open starts, or null: cutting there keeps code whole. */
export function unclosedFence(lines: readonly string[]): number | null {
  const fences = fenceWalker();
  for (const text of lines) fences.isCode(text);
  return fences.unclosed();
}

export type Progress = { done: number; total: number };

export function progress(body: string): Progress {
  const all = tasks(body);
  return { done: all.filter((b) => b.done).length, total: all.length };
}

/**
 * What a note's checkboxes show as progress: nothing for a template, whose tasks are there for the
 * notes made from it, which count their own. Decided here so every client agrees.
 */
export function noteProgress(note: { tags: readonly string[]; body: string }): Progress {
  return hasRole(note.tags, "template") ? { done: 0, total: 0 } : progress(note.body);
}
