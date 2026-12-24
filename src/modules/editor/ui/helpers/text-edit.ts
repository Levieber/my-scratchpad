// The Write view's helpers: what a toolbar button or a shortcut does to the body and the selection.
// Pure, so they are tested without a textarea; each returns the new text and where the selection
// goes, and writes only the markdown a person would have typed.

import { inFences } from "@/modules/notes/domain/checklist";

/** A textarea's text and selection. */
export type TextSel = { value: string; start: number; end: number };

// `lastIndexOf` reads a negative index as 0, which would find a newline at the very start.
const lineStart = (value: string, at: number) =>
  at === 0 ? 0 : value.lastIndexOf("\n", at - 1) + 1;
const lineEnd = (value: string, at: number) => {
  const i = value.indexOf("\n", at);
  return i === -1 ? value.length : i;
};

/**
 * `**bold**` or `_italic_` around the selection, or taken off when it already has them; with
 * nothing selected, the pair with the cursor between.
 */
export function wrap({ value, start, end }: TextSel, mark: string): TextSel {
  const m = mark.length;
  const inner = value.slice(start, end);
  if (inner.length >= 2 * m && inner.startsWith(mark) && inner.endsWith(mark))
    return {
      value: value.slice(0, start) + inner.slice(m, -m) + value.slice(end),
      start,
      end: end - 2 * m,
    };
  if (value.slice(start - m, start) === mark && value.slice(end, end + m) === mark)
    return {
      value: value.slice(0, start - m) + inner + value.slice(end + m),
      start: start - m,
      end: end - m,
    };
  return {
    value: value.slice(0, start) + mark + inner + mark + value.slice(end),
    start: start + m,
    end: end + m,
  };
}

/** `[text](url)` from the selection, with `url` selected to type over; a selected address becomes the target. */
export function link({ value, start, end }: TextSel): TextSel {
  const inner = value.slice(start, end);
  const head = value.slice(0, start);
  const tail = value.slice(end);
  if (/^https?:\/\/\S+$/.test(inner))
    return { value: `${head}[](${inner})${tail}`, start: start + 1, end: start + 1 };
  const at = start + inner.length + 3;
  return { value: `${head}[${inner}](url)${tail}`, start: at, end: at + 3 };
}

const INDENT = "  ";

/** The whole lines a selection touches; one it only reaches the start of isn't touched. */
function touched({ value, start, end }: TextSel) {
  const from = lineStart(value, start);
  const to = lineEnd(value, end > start ? end - 1 : start);
  return { from, to, lines: value.slice(from, to).split("\n") };
}

const leadOf = (line: string) => /^[ \t]*/.exec(line)![0].length;

/** The nearest line with text above that is indented `width` or less. */
const lineAbove = (above: string[], width: number) =>
  above.findLast((l) => l.trim() !== "" && leadOf(l) <= width);

/** The list item a line indented `width` follows, if it follows one. */
function itemAbove(above: string[], width: number) {
  const line = lineAbove(above, width);
  return line === undefined ? null : ITEM.exec(line);
}

/** Where a numbered item's text starts, which is where markdown nests under it. */
function numberedTextAt(line: string) {
  const [, lead = "", marker = "", gap = ""] = ITEM.exec(line) ?? [];
  return /^\d/.test(marker) ? lead.length + marker.length + gap.length : null;
}

/**
 * How far a list item moves to nest under the one above: to that item's text when it is numbered
 * ("1. " takes three spaces, "10. " four), else two.
 */
function stepAt(above: string[], width: number) {
  const column = numberedTextAt(lineAbove(above, width) ?? "");
  return column === null ? INDENT.length : Math.max(INDENT.length, column - width);
}

/** The number after that of the item at `width` in the list still open there. */
function nextNumber(above: string[], width: number) {
  const [, lead, marker = ""] = itemAbove(above, width) ?? [];
  const n = Number.parseInt(marker, 10);
  return lead?.length === width && !Number.isNaN(n) ? n + 1 : null;
}

/** Whether each line from the one starting at `from` on is code, which holds no list. */
function codeLines(value: string, from: number) {
  return inFences(value.split("\n")).slice(value.slice(0, from).split("\n").length - 1);
}

/** The lines before `from` that a list can be made of: code is left out. */
function linesAbove(value: string, from: number) {
  if (from === 0) return [];
  const lines = value.slice(0, from - 1).split("\n");
  const code = inFences(lines);
  return lines.filter((_, i) => !code[i]);
}

/**
 * Moves each touched line by `shift(line)` columns, renumbering from `number` the numbered items
 * that were level with the first; the selection stays on the same characters.
 */
function moveLines(sel: TextSel, shift: (line: string) => number, number: number | null): TextSel {
  const { value, start, end } = sel;
  const { from, to, lines } = touched(sel);
  const level = leadOf(lines[0]!);
  const code = codeLines(value, from);
  let next = number;
  const moved = lines.map((line, i) => {
    const by = shift(line);
    const lead = leadOf(line);
    let text = by > 0 ? " ".repeat(by) + line : line.slice(-by);
    const digits =
      lead === level && !code[i] ? /^\d+(?=[.)]\s)/.exec(line.slice(lead))?.[0] : undefined;
    let grown = 0;
    if (digits !== undefined && next !== null) {
      const now = String(next++);
      grown = now.length - digits.length;
      text = text.slice(0, lead + by) + now + text.slice(lead + by + digits.length);
    }
    const column = (at: number) => (at > lead ? at + by + grown : Math.max(0, at + by));
    return { was: line, text, column };
  });
  const block = moved.map((l) => l.text).join("\n");
  const place = (at: number) => {
    if (at < from) return at;
    if (at > to) return at + block.length - (to - from);
    let was = from;
    let now = from;
    for (const line of moved) {
      if (at <= was + line.was.length) return now + line.column(at - was);
      was += line.was.length + 1;
      now += line.text.length + 1;
    }
    return from + block.length;
  };
  return {
    value: value.slice(0, from) + block + value.slice(to),
    start: place(start),
    end: place(end),
  };
}

/** Nests each line the selection touches one level: two spaces, or what a numbered list needs. */
export function indent(sel: TextSel): TextSel {
  const { from, lines } = touched(sel);
  const above = linesAbove(sel.value, from);
  const first = lines[0]!;
  const width = leadOf(first);
  const item = ITEM.test(first) && !codeLines(sel.value, from)[0];
  const step = item ? stepAt(above, width) : INDENT.length;
  // A list's first item has nothing to nest under, so it keeps its number.
  const number = item && itemAbove(above, width) ? (nextNumber(above, width + step) ?? 1) : null;
  return moveLines(sel, () => step, number);
}

/**
 * Takes one level (or a tab) off each line the selection touches; a cursor inside what goes ends
 * up at its line's start.
 */
export function unindent(sel: TextSel): TextSel {
  const { from, lines } = touched(sel);
  const above = linesAbove(sel.value, from);
  const first = lines[0]!;
  const width = leadOf(first);
  // Wider than two only under a numbered item's text, where `indent` puts it: back to its level.
  const parent = lineAbove(above, width - 1) ?? "";
  const under = numberedTextAt(parent) === width;
  const item = ITEM.test(first) && !codeLines(sel.value, from)[0];
  const step = item && under ? width - leadOf(parent) : INDENT.length;
  const cut = (line: string) =>
    line.startsWith("\t") ? 1 : Math.min(step, /^ */.exec(line)![0].length);
  // A first line with nothing to take stays in its list, so its number stays as written.
  const number = cut(first) ? nextNumber(above, width - cut(first)) : null;
  return moveLines(sel, (line) => -cut(line), number);
}

export type LineKind = "heading" | "bullet" | "task";

const PREFIX: Record<LineKind, string> = { heading: "## ", bullet: "- ", task: "- [ ] " };

// What a line already starts with: an indent, then a heading, or a list item that may be a task.
const LINE = /^(\s*)(#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/;

const kindOf = (line: string): LineKind | null => {
  const p = LINE.exec(line)?.[2] ?? "";
  if (!p) return null;
  if (p.startsWith("#")) return "heading";
  return /\[[ xX]\]/.test(p) ? "task" : "bullet";
};

/**
 * Makes each line the selection touches a heading, a bullet or a task, in place of what it was;
 * when they all already are, makes them plain lines again.
 */
export function setLines(sel: TextSel, kind: LineKind): TextSel {
  const { value, start, end } = sel;
  const { from, to, lines } = touched(sel);
  const off = lines.every((l) => kindOf(l) === kind);
  const deltas: number[] = [];
  const next = lines.map((line) => {
    const [whole = "", lead = ""] = LINE.exec(line) ?? [];
    // A heading has no indent of its own; a list item keeps its nesting.
    const keep = kind === "heading" ? "" : lead;
    const out = off
      ? lead + line.slice(whole.length)
      : keep + PREFIX[kind] + line.slice(whole.length);
    deltas.push(out.length - line.length);
    return out;
  });
  const total = deltas.reduce((a, b) => a + b, 0);
  return {
    value: value.slice(0, from) + next.join("\n") + value.slice(to),
    start: Math.max(from, start + deltas[0]!),
    end: Math.max(from, end + total),
  };
}

const ITEM = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\](?:\s+|$))?/;

/**
 * Enter in a list item: the next item, numbered and a task if this one is; Enter on an empty item
 * ends the list instead. Null outside a list, or with text selected: Enter does what it always does.
 */
export function continueList({ value, start, end }: TextSel): TextSel | null {
  if (start !== end) return null;
  const from = lineStart(value, start);
  const to = lineEnd(value, start);
  const line = value.slice(from, to);
  const m = ITEM.exec(line);
  if (!m || start - from < m[0].length) return null;
  const [marker, lead = "", bullet = "-", gap = " ", box] = m;
  if (!line.slice(marker.length).trim())
    return { value: value.slice(0, from) + value.slice(to), start: from, end: from };
  const n = Number.parseInt(bullet, 10);
  const next = Number.isNaN(n) ? bullet : `${n + 1}${bullet.slice(-1)}`;
  const insert = `\n${lead}${next}${gap}${box ? "[ ] " : ""}`;
  const at = start + insert.length;
  return { value: value.slice(0, start) + insert + value.slice(start), start: at, end: at };
}

// `- - -` and `* * *` start like a list item but draw a line.
const RULE = /^\s*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/** Whether Tab indents here rather than moving focus: on a list item, or over several lines. */
export function tabIndents(sel: TextSel) {
  const { from, lines } = touched(sel);
  if (lines.length > 1) return true;
  const line = lines[0]!;
  return ITEM.test(line) && !RULE.test(line) && !codeLines(sel.value, from)[0];
}
