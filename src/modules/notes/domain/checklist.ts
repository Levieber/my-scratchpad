// Markdown task lists (`- [ ] item`), read out of note bodies. Pure, so storage and clients share it.
import { hasRole } from "@/modules/access/domain/roles";

const BOX = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\](?:\s+(.*))?$/;

// A fence opens with three or more backticks or tildes (a backtick fence's info string has no
// backtick) and closes on the same character, at least as many, with nothing after them.
const OPEN = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;

/** A list item's marker with the space around it, then its text. */
const ITEM = /^(\s*(?:[-*+]|\d{1,9}[.)])[ \t]+)(\S.*)$/;
const STARTS_BLOCK = /^\s*(?:`{3}|~{3}|#{1,6}(?:\s|$)|>)/;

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

/** The column a line's text starts at, with a tab reaching the next multiple of four. */
function columnOf(space: string): number {
  let column = 0;
  for (const char of space) column += char === "\t" ? 4 - (column % 4) : 1;
  return column;
}

/**
 * Follows lines through code fences: `isCode` says whether a line is a fence or inside one. A
 * fence is indented by three spaces at most, counted from the text of the list item it is in.
 * Further in, its backticks are only text, and taking them for a fence hides every task below. It
 * ends with that item, even when nothing closes it.
 */
function fenceWalker() {
  let fence: string | null = null;
  /** The column the text of each list item around the line starts at, outermost first. */
  const items: number[] = [];
  let afterBlank = true;
  let opened = -1;
  let line = -1;
  const isFence = (column: number) => column - (items.at(-1) ?? 0) < 4;
  return {
    isCode(text: string) {
      line++;
      const space = /^\s*/.exec(text)![0];
      if (space.length === text.length) {
        afterBlank = true;
        return fence !== null;
      }
      const column = columnOf(space);
      const item = ITEM.exec(text);
      // Plain text right below an item goes on with it, however little it is indented.
      const starts = STARTS_BLOCK.test(text);
      while (column < (items.at(-1) ?? 0)) {
        const outside = items.at(-2) ?? 0;
        if (!afterBlank && !item && !(starts && column - outside < 4)) break;
        items.pop();
        fence = null;
      }
      afterBlank = false;
      if (fence) {
        const close = /^\s*(`{3,}|~{3,})\s*$/.exec(text)?.[1];
        if (close && close[0] === fence[0] && close.length >= fence.length && isFence(column))
          fence = null;
        return true;
      }
      if (item) items.push(columnOf(item[1]!.replace(/\S/g, " ")));
      fence = item || isFence(column) ? (OPEN.exec(item ? item[2]! : text)?.[1] ?? null) : null;
      if (fence) opened = line;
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
