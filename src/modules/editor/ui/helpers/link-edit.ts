// Writing a `[[link]]` in the Write view's textarea: the helpers beside those of text-edit.ts.
import { inFences } from "@/modules/notes/domain/checklist";

import type { TextSel } from "./text-edit";

/** The `[[` the cursor is inside and what is typed after it, where a link to a note is being written. */
export function linkQuery({ value, start, end }: TextSel): { from: number; query: string } | null {
  if (start !== end) return null;
  // `[[` in a code block is code (a TOML `[[field]]`), never a link being written.
  if (inFences(value.slice(0, start).split("\n")).at(-1)) return null;
  // The target can't hold a newline: only the line the caret is on is read.
  const lineFrom = value.lastIndexOf("\n", start - 1) + 1;
  const m = /\[\[([^[\]|\n]*)$/.exec(value.slice(lineFrom, start));
  return m ? { from: start - m[0].length, query: m[1]! } : null;
}

/** The link being written (`[[` and what follows it) replaced by `picked`, the cursor after it. */
export function pickLink({ value, end }: TextSel, from: number, picked: string): TextSel {
  // A `]]` already there (a link being edited) is part of the one picked.
  const tail = value.slice(end).replace(/^\]\]/, "");
  const at = from + picked.length;
  return { value: value.slice(0, from) + picked + tail, start: at, end: at };
}

/**
 * Inserts a picked note link (`[[id|title]]`): replaces an open `[[…` query (at the cursor or at
 * `openFrom`) cleanly, or replaces the current selection / inserts at the cursor, leaving the
 * cursor immediately after the inserted link.
 */
export function insertNoteLink(sel: TextSel, picked: string, openFrom?: number | null): TextSel {
  const active = linkQuery(sel);
  if (active) return pickLink(sel, active.from, picked);
  if (
    openFrom !== null &&
    openFrom !== undefined &&
    openFrom >= 0 &&
    openFrom <= sel.start &&
    sel.value.slice(openFrom, openFrom + 2) === "[[" &&
    !/[[\]|\n]/.test(sel.value.slice(openFrom + 2, sel.start))
  ) {
    return pickLink(sel, openFrom, picked);
  }
  const at = sel.start + picked.length;
  return {
    value: sel.value.slice(0, sel.start) + picked + sel.value.slice(sel.end),
    start: at,
    end: at,
  };
}
