// Markdown task lists (`- [ ] item`), read out of note bodies. Pure, so storage and clients share it.
import { hasRole } from "@/modules/access/domain/roles";

const BOX = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\](?:\s+(.*?))?\r?$/;

// A fence opens with three or more backticks or tildes (a backtick fence's info string has no
// backtick) and closes on the same character, at least as many, with nothing after them.
const OPEN = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;

const MARKER = /^\s*(?:[-*+]|(\d{1,9})[.)])(?:[ \t]+|$)/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const STARTS_BLOCK = /^\s*(?:`{3}|~{3}|#{1,6}(?:\s|$)|>)/;
const FOOTNOTE = /^ {0,3}\[\^[^\]]+\]:[ \t]*(.*)$/;
/** A link's address, kept apart from the text that uses it. */
const REFERENCE = /^ {0,3}\[(?!\^)[^\]]+\]:[ \t]*\S/;
/** The column a footnote's lines after its first start at. */
const FOOTNOTE_TEXT = 4;
/** How far in from the text around it the Read view still finds a marker. */
const MARKER_REACH = 8;
/** Most items read from one line (`- - a` is two): as deep as the Read view goes. */
const MAX_NESTED = 64;

/** What front matter starts and ends with: this alone, or it is any other rule. */
const FRONT_RULE = /^---\r?$/;

export type Task = { /** 0-based line in the body. */ line: number; done: boolean };

/**
 * How many of a note's first lines are front matter, its two `---` included. The Markdown parser
 * leaves them out before it reads the rest, so nothing in them is a task or opens code.
 */
export function frontMatterLines(lines: readonly string[]): number {
  if (!FRONT_RULE.test(lines[0]?.replace(/^\uFEFF/, "") ?? "")) return 0;
  return lines.findIndex((line, i) => i > 0 && FRONT_RULE.test(line)) + 1;
}

/**
 * Each checkbox item outside code fences, in order. An example in a fence isn't a task, and
 * neither is an empty `- [ ]` placeholder (templates leave one to type into). The PWA's Read view
 * maps its Nth rendered checkbox to the Nth of these, so this is what a tick edits, and a fence
 * has to close where the renderer closes it: a shorter fence inside a longer one is only text.
 */
export function tasks(body: string): Task[] {
  const found: Task[] = [];
  const lines = body.split("\n");
  const front = frontMatterLines(lines);
  const fences = fenceWalker(front);
  for (const [line, text] of lines.entries()) {
    if (fences.isCode(text) || line < front) continue;
    const m = BOX.exec(text);
    if (m && (m[2] ?? "").trim()) found.push({ line, done: m[1] !== " " });
  }
  return found;
}

/** The column `text` ends at when it starts at `column`: a tab reaches the next multiple of four. */
function columnAfter(text: string, column = 0): number {
  let at = column;
  for (const char of text) at += char === "\t" ? 4 - (at % 4) : 1;
  return at;
}

/**
 * A list item around a line: the columns its marker and its text start at, and how many of them
 * `tabsAsSpaces` leaves out. A tab after the marker counts as one column in `to`, as the Read view
 * reads it, so that what is under `1.<tab>text` is in it with two or three spaces too.
 */
type Item = { from: number; to: number; without: number };

/** Where in `text` what is left of it is a rule (`* * *`), as the first place and the last. */
function ruleAt(text: string): [number, number] {
  const end = text.trimEnd().length;
  const mark = text[end - 1]!;
  if (!"-*_".includes(mark)) return [0, -1];
  let [first, last, marks] = [end, -1, 0];
  for (let i = end - 1; i >= 0 && (text[i] === mark || /\s/.test(text[i]!)); i--) {
    first = i;
    if (text[i] === mark && ++marks === 3) last = i;
  }
  return [first, last];
}

/** The space after a marker, as it is written and counted. */
const gapOf = (space: string) => (space === "" || space.includes("\t") ? " " : space);

/** The items that a line opens, what is left of it after their markers, and its column. */
function opensItems(text: string, isItem: (from: number, number: string | undefined) => boolean) {
  const items: Item[] = [];
  let at = 0;
  let from = columnAfter(/^\s*/.exec(text)![0]);
  let rule: [number, number] | undefined;
  while (items.length < MAX_NESTED) {
    const rest = text.slice(at);
    const marker = MARKER.exec(rest);
    if (!marker || (!items.length && !isItem(from, marker[1]))) break;
    rule ??= ruleAt(text);
    if (at >= rule[0] && at <= rule[1]) break;
    const mark = marker[0].trim();
    const gap = gapOf(marker[0].trimStart().slice(mark.length));
    items.push({ from, to: from + mark.length + gap.length, without: 0 });
    at += marker[0].length;
    from = columnAfter(marker[0].trimStart(), from);
  }
  const rest = text.slice(at);
  // Beside a fence the whole gap counts, and is written: the lines of its code are indented to it,
  // and further out the parser would take one like `[a]: b` for a definition.
  const last = items.at(-1);
  if (last && OPEN.test(rest)) last.to = from;
  return { items, rest, end: from };
}

/**
 * Follows lines through code fences: `isCode` says whether a line is a fence or inside one. A
 * fence is indented by three spaces at most, counted from the text of the list item or footnote it
 * is in. Further in, its backticks are only text, and taking them for a fence hides every task
 * below. It ends with that item, even when nothing closes it. The first `front` lines are front
 * matter, which it only counts.
 */
function fenceWalker(front: number) {
  let fence: string | null = null;
  /** The items around the line, outermost first. */
  let around: Item[] = [];
  let afterBlank = true;
  /** Whether the line above is text or code, which a line can go on with. */
  let goesOn = false;
  /** What was around a footnote, which the Read view takes out before it reads the rest. */
  let outside: { around: Item[]; goesOn: boolean; afterBlank: boolean } | undefined;
  let opened = -1;
  /** The column the text of the code starts at, which its lines are indented to. */
  let codeColumn = 0;
  let line = -1;
  const textColumn = (depth = 1) => around.at(-depth)?.to ?? 0;
  /** The column that `tabsAsSpaces` writes for `column`: on the same side of each item's text. */
  const placed = (column: number) => {
    // Searched by halves: a long note can have each of its lines below a list nested deep.
    let [inside, after] = [-1, around.length];
    while (after - inside > 1) {
      const middle = (inside + after) >> 1;
      if (around[middle]!.to <= column) inside = middle;
      else after = middle;
    }
    const next = around[inside + 1];
    const at = column - (around[inside]?.without ?? 0);
    return next ? Math.min(at, next.to - next.without - 1) : at;
  };
  /** The column that the text of the innermost item is written at. */
  const writtenText = () => textColumn() - (around.at(-1)?.without ?? 0);
  let indent = 0;
  let codeIndent = 0;
  /** The column that a fence has to be near to close the one that is open. */
  let closesAt = 0;
  /** The column written for a fence that opens on the line, beside a marker. */
  let besideMarker: number | null = null;
  /** Whether the line is the text of code, or the fence that ends it. */
  let isText = false;
  const leaveFootnote = () => {
    if (!outside) return;
    ({ around, goesOn, afterBlank } = outside);
    outside = undefined;
    fence = null;
  };
  // Right below text or code, or further out than the item above, only a list's first number starts
  // one: "in\n2024. Then" is text.
  const isItem = (from: number, number: string | undefined) =>
    (!goesOn && (afterBlank || from >= textColumn())) ||
    number === undefined ||
    Number(number) === 1 ||
    around.some((item) => item.from === from);
  const read = (text: string): boolean => {
    const space = /^\s*/.exec(text)![0];
    if (space.length === text.length) {
      indent = columnAfter(space);
      if (indent < FOOTNOTE_TEXT) leaveFootnote();
      afterBlank = true;
      goesOn = false;
      isText = fence !== null;
      return isText;
    }
    const column = columnAfter(space);
    indent = column;
    isText = false;
    if (column < FOOTNOTE_TEXT) leaveFootnote();
    if (!fence && REFERENCE.test(text)) return false;
    const footnote = fence ? null : FOOTNOTE.exec(text);
    if (footnote) {
      outside = { around, goesOn, afterBlank };
      around = [{ from: 0, to: FOOTNOTE_TEXT, without: 0 }];
      goesOn = false;
      const opens = footnote[1]!.trim() !== "" && read(" ".repeat(FOOTNOTE_TEXT) + footnote[1]!);
      indent = column;
      return opens;
    }
    const { items, rest, end } = opensItems(text, isItem);
    const starts = STARTS_BLOCK.test(text) || RULE.test(text);
    let left: Item | undefined;
    while (column < textColumn()) {
      // Plain text right below an item goes on with it, however little it is indented.
      if (!afterBlank && !items.length && !(starts && column - textColumn(2) < 4)) break;
      left = around.pop();
      fence = null;
    }
    afterBlank = false;
    indent = placed(column);
    // Beside the marker of the item it leaves, it is written beside it too.
    if (left && column >= left.from)
      indent = Math.min(column - left.without, left.to - left.without - 1);
    if (fence) {
      isText = true;
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(text)?.[1];
      const closes = close && close[0] === fence[0] && close.length >= fence.length;
      if (closes && column - closesAt < 4) fence = null;
      goesOn = fence !== null;
      return true;
    }
    const mayOpen = items.length > 0 || indent - writtenText() < 4;
    if (items.length) {
      indent = Math.min(indent, writtenText() + MARKER_REACH);
      let at = indent;
      for (const item of items) {
        around.push({ ...item, without: item.from - at });
        at += item.to - item.from;
      }
    }
    fence = mayOpen ? (OPEN.exec(rest)?.[1] ?? null) : null;
    if (fence) {
      opened = line;
      codeColumn = items.length ? end : Math.max(column, textColumn());
      if (items.length) besideMarker = writtenText();
      codeIndent = items.length
        ? writtenText()
        : codeColumn === column
          ? indent
          : placed(codeColumn);
      closesAt = codeColumn - codeIndent + writtenText();
    }
    goesOn = fence !== null || (!(starts && mayOpen) && rest !== "");
    return fence !== null;
  };
  return {
    isCode(text: string) {
      line++;
      besideMarker = null;
      return line >= front && read(text.replace(/\r$/, ""));
    },
    isText: () => isText,
    besideMarker: () => besideMarker,
    /** The column to write the line at. */
    indent: () => indent,
    /** Where the text of the code starts, and the column to write what is at `column` of it. */
    codeColumn: () => codeColumn,
    codeAt: (column: number) =>
      column < codeColumn ? Math.min(placed(column), codeIndent) : codeIndent,
    /** The line the fence still open after the last line opened on, if one is. */
    unclosed: () => (fence ? opened : null),
  };
}

/** What the parser takes out of the text, wherever it is, as the definition of a link or footnote. */
export const DEFINES = /^ {0,3}\[[^\]]+\]:/;

/** What a line starts with that says which list item it is in: spaces, tabs and markers. */
const LEAD = /^([^\S\r]*)((?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*)/;

/**
 * The body with the tabs that indent its lines as the spaces they stand for, for the Markdown
 * parser: it doesn't count a tab as indentation, so a list nested with tabs comes out flat
 * (https://github.com/TanStack/markdown/issues/58). Once it does, leave this out and see
 * which tests fail: what is under a marker with a tab after it may still need it. Only
 * what is read to be shown goes through here, never what is saved. A tab in the text of a code
 * block stays, and so does one in a quote. A marker further in than the parser looks for one is
 * brought to where it does, with all that is in its item. Whatever looks for the blocks that the
 * app shows reads the body through this too, or it could miss one that a visitor would see.
 */
export function tabsAsSpaces(body: string): string {
  if (!body.includes("\t")) return body;
  const lines = body.split("\n");
  const front = frontMatterLines(lines);
  const fences = fenceWalker(front);
  return lines
    .map((text, i) => {
      fences.isCode(text);
      if (i < front) return text;
      if (fences.isText()) {
        const upTo = fences.codeColumn();
        let [column, taken] = [0, 0];
        for (; column < upTo && (text[taken] === "\t" || text[taken] === " "); taken++)
          column += text[taken] === "\t" ? 4 - (column % 4) : 1;
        const past = Math.max(0, column - upTo);
        const line = " ".repeat(fences.codeAt(column) + past) + text.slice(taken);
        // Level with its code instead, where the parser doesn't take it for a definition.
        return DEFINES.test(line) && !DEFINES.test(text)
          ? " ".repeat(fences.codeAt(upTo)) + text.slice(taken)
          : line;
      }
      const [lead, space, markers] = LEAD.exec(text) as unknown as [string, string, string];
      if (!lead.includes("\t") && fences.indent() === space.length) return text;
      const written = " ".repeat(fences.indent()) + markers.replace(/[ \t]+/g, gapOf);
      const fenceAt = fences.besideMarker();
      const start = fenceAt === null ? written : written.trimEnd().padEnd(fenceAt);
      const line = start + text.slice(lead.length);
      // Too far in to define a link or a footnote as it is written, it is still text further out.
      return DEFINES.test(line) && !DEFINES.test(text) ? line.replace("[", "\\[") : line;
    })
    .join("\n");
}

/** What each of `lines` is to a code block: the fence that opens or closes it, its text, or null. */
export function fenceLines(lines: readonly string[]): ("open" | "text" | "close" | null)[] {
  const fences = fenceWalker(frontMatterLines(lines));
  return lines.map((text) => {
    if (!fences.isCode(text)) return null;
    if (!fences.isText()) return "open";
    return fences.unclosed() === null ? "close" : "text";
  });
}

/** Whether each of `lines` is a fence or inside one. */
export function inFences(lines: readonly string[]): boolean[] {
  const fences = fenceWalker(frontMatterLines(lines));
  return lines.map((text) => fences.isCode(text));
}

/** Where a code fence that `lines` leave open starts, or null: cutting there keeps code whole. */
export function unclosedFence(lines: readonly string[]): number | null {
  const fences = fenceWalker(frontMatterLines(lines));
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
