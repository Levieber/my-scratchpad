// Exact-text edits of a note's body (`POST /api/notes/:id/replace`): what an agent or a script
// changes in a long note without sending it whole. Pure, so the server applies it inside the
// write's transaction and the laws (test/modules/notes/domain/replace-laws.test.ts) check it apart.

import { MAX_GROWN_LENGTH } from "./note-size";

/** Replaces `old` (never empty: the API refuses it) by `new`, once, or everywhere with `replace_all`. */
export type Edit = { old: string; new: string; replace_all?: boolean | undefined };

export type EditsApplied =
  | { ok: true; body: string }
  | { ok: false; code: "matchNotFound" | "noteTooLarge"; index: number }
  | { ok: false; code: "ambiguousMatch"; index: number; count: number };

/**
 * `edits` applied in order, each to the text the ones before it left; or the first that can't be:
 * its old text is missing, found more than once without `replace_all` (a long note may repeat a
 * line, and the wrong one changed is worse than a refusal), or its new text would make the note grow
 * past the limit. Matches are exact and counted left
 * to right without overlapping; the new text is written as it is (split and join, since
 * `String.replace` would read `$&` in it as a pattern).
 */
export function applyEdits(body: string, edits: readonly Edit[]): EditsApplied {
  let text = body;
  for (const [index, edit] of edits.entries()) {
    const parts = text.split(edit.old);
    const count = parts.length - 1;
    if (count === 0) return { ok: false, code: "matchNotFound", index };
    if (count > 1 && edit.replace_all !== true)
      return { ok: false, code: "ambiguousMatch", index, count };
    const length = text.length + count * (edit.new.length - edit.old.length);
    if (length > text.length && length > MAX_GROWN_LENGTH)
      return { ok: false, code: "noteTooLarge", index };
    text = parts.join(edit.new);
  }
  return { ok: true, body: text };
}
