// Links between notes: `[[Note title]]`, `[[id]]`, or `[[target|what it reads as]]`, pad's
// markdown extension (shared/markdown.ts). Pure, so the server finds backlinks and rewrites links
// on rename, and the PWA renders links by the same reading.
import { inFences } from "./checklist";

export type NoteLink = { target: string; text: string };

/** One link where it starts: `[[`, a target, an optional `|text`, `]]`, all on one line. */
export const NOTE_LINK = /\[\[([^[\]|\n]+?)(?:\|([^[\]\n]+?))?\]\]/;

// Code shows text as it is: a link written in it is an example, not a link. Matched alongside
// NOTE_LINK in one pass so noteLinks and rewriteLinks always agree on what is a link.
const INLINE_OR_LINK = new RegExp(`(\`+)[^\`]*?\\1|${NOTE_LINK.source}`, "g");

const UNLINKABLE = /[[\]|\n]/;

/** Whether `title` can appear inside `[[…]]` as a valid link target. */
export const isValidLinkTarget = (title: string) =>
  title.trim().length > 0 && !UNLINKABLE.test(title);

/** The links in `body`, in order, outside code. */
export function noteLinks(body: string): NoteLink[] {
  const found: NoteLink[] = [];
  const lines = body.split("\n");
  const fenced = inFences(lines);
  for (let i = 0; i < lines.length; i++) {
    if (fenced[i]) continue;
    for (const m of lines[i]!.matchAll(INLINE_OR_LINK)) {
      if (m[1] !== undefined) continue;
      const target = m[2]!.trim();
      if (target) found.push({ target, text: (m[3] ?? m[2]!).trim() });
    }
  }
  return found;
}

/**
 * Rewrites every `[[from]]` and `[[from|text]]` in `body` (outside code fences and inline code,
 * matching `from` by `sameTitle`) to `[[to]]` / `[[to|text]]`, keeping custom text as written.
 */
export function rewriteLinks(body: string, from: string, to: string): string {
  const next = to.trim();
  if (!from.trim() || !isValidLinkTarget(next) || sameTitle(from, next)) return body;
  const lines = body.split("\n");
  const fenced = inFences(lines);
  let changed = false;
  const out = lines.map((line, i) => {
    if (fenced[i] || !line.includes("[[")) return line;
    return line.replace(
      INLINE_OR_LINK,
      (
        match,
        code: string | undefined,
        rawTarget: string | undefined,
        rawText: string | undefined,
      ) => {
        if (code !== undefined || rawTarget === undefined || !sameTitle(rawTarget, from))
          return match;
        changed = true;
        return rawText === undefined ? `[[${next}]]` : `[[${next}|${rawText}]]`;
      },
    );
  });
  return changed ? out.join("\n") : body;
}

/** The targets written in a body, once each, in order. */
export const targetsIn = (body: string) => [...new Set(noteLinks(body).map((l) => l.target))];

/** Whether a link's `target` names the note with this id and title, by id or by title. */
export const namesNote = (target: string, note: { id: string; title: string }) =>
  target === note.id || sameTitle(target, note.title);

/** A title as links compare it: ignoring case and the spaces around it. */
export const titleKey = (title: string) => title.trim().toLowerCase();

export const sameTitle = (a: string, b: string) => titleKey(a) === titleKey(b);
