// Links between notes: `[[Note title]]`, `[[id]]`, or `[[target|what it reads as]]`, pad's
// markdown extension (blocks/domain/markdown.ts). Pure, so the server finds backlinks and rewrites links
// on rename, and the PWA renders links by the same reading.
import type { LinkedNote } from "@/shared/domain/domain";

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
  return mapLinks(body, (target, text) =>
    sameTitle(target, from)
      ? text === undefined
        ? `[[${next}]]`
        : `[[${next}|${text}]]`
      : undefined,
  );
}

/** A link to `note` that names it by id and reads as its title, so a rename leaves it pointing at it. */
export const linkTo = (note: { id: string; title: string }) =>
  isValidLinkTarget(note.title) ? `[[${note.id}|${note.title.trim()}]]` : `[[${note.id}]]`;

/** Rewrites each link outside code by `change(target, text)`, which answers the link's new form, or undefined to keep it. */
function mapLinks(
  body: string,
  change: (target: string, text: string | undefined) => string | undefined,
): string {
  if (!body.includes("[[")) return body;
  const lines = body.split("\n");
  const fenced = inFences(lines);
  return lines
    .map((line, i) => {
      if (fenced[i] || !line.includes("[[")) return line;
      return line.replace(
        INLINE_OR_LINK,
        (
          match,
          code: string | undefined,
          rawTarget: string | undefined,
          rawText: string | undefined,
        ) => {
          if (code !== undefined || rawTarget === undefined) return match;
          const target = rawTarget.trim();
          return (target ? change(target, rawText) : undefined) ?? match;
        },
      );
    })
    .join("\n");
}

/**
 * Rewrites every `[[Title]]` / `[[Title|text]]` in `body` (outside code) that `resolve` finds a
 * note for to `[[id|Title]]` / `[[id|text]]`; a link already naming its note by id, or naming none,
 * stays as written.
 */
export const linksById = (
  body: string,
  resolve: (target: string) => { id: string; title: string } | undefined,
) =>
  mapLinks(body, (target, text) => {
    const note = resolve(target);
    if (!note || note.id === target) return undefined;
    return text === undefined ? linkTo(note) : `[[${note.id}|${text}]]`;
  });

/** A link by an id `hidden` says, as its label in plain text: the label stays, the id and the link don't. */
export const withoutIds = (body: string, hidden: (id: string) => boolean) =>
  mapLinks(body, (target, text) => (text !== undefined && hidden(target) ? text : undefined));

/** The targets written in a body, once each, in order. */
export const targetsIn = (body: string) => [...new Set(noteLinks(body).map((l) => l.target))];

/** Whether a link's `target` names the note with this id and title, by id or by title. */
export const namesNote = (target: string, note: { id: string; title: string }) =>
  target === note.id || sameTitle(target, note.title);

/** A title as links compare it: ignoring case and the spaces around it. */
export const titleKey = (title: string) => title.trim().toLowerCase();

export const sameTitle = (a: string, b: string) => titleKey(a) === titleKey(b);

/**
 * The note a link to `target` opens, as `GET /api/notes/named` answered it. Without the server's
 * `link` (an older one), several notes with the title are `ambiguous`: which is the latest isn't
 * known, and a guess could open another note than the link does elsewhere.
 */
export function noteLinked(
  target: string,
  {
    byId,
    byTitle,
    link,
  }: {
    byId: LinkedNote | null;
    byTitle: readonly LinkedNote[];
    link?: LinkedNote | null | undefined;
  },
): LinkedNote | "ambiguous" | null {
  if (link !== undefined) return link;
  if (byId?.id === target.trim()) return byId;
  return byTitle.length > 1 ? "ambiguous" : (byTitle[0] ?? null);
}
