// What sharing a note would bring along: the notes it links to and its embedded views show that
// aren't shared yet, counted once each, and how to say so.
import type { Share, SharePreview } from "@/shared/domain/domain";
import { t } from "@/shared/ui/helpers/lang";

export type ShareSet = {
  /** Notes not shared yet, a note both linked and shown counted once. */
  count: number;
  /** What to ask the server for: only the kinds that would bring something. */
  flags: { embeds: boolean; links: boolean };
};

export function shareSet(preview: SharePreview | undefined): ShareSet {
  const linked = preview?.linked.filter((n) => !n.shared) ?? [];
  const embedded = preview?.embedded.filter((n) => !n.shared) ?? [];

  return {
    count: new Set([...linked, ...embedded].map((n) => n.id)).size,
    flags: { embeds: embedded.length > 0, links: linked.length > 0 },
  };
}

/** How many notes are shared only because the note's link brought them in, or one of those did. */
export function broughtIn(shares: readonly Share[], id: string): number {
  const by = Map.groupBy(shares, (s) => s.via);
  const found = [id];
  // Goes on over what it adds: each of those may have brought others.
  for (const one of found) found.push(...(by.get(one) ?? []).map((s) => s.note_id));
  return found.length - 1;
}

const NAMED = 3;

/**
 * The notes a visitor gets no text of: the note itself, and the others that have a link, or get one
 * with it (`along`), the first few by name. One that nobody can open has nothing to warn about.
 */
export function textHiddenOf(id: string, preview: SharePreview | undefined, along: boolean) {
  // An older server doesn't say.
  const all = preview?.text_hidden ?? [];
  const own = all.some((note) => note.id === id);
  const others = all.filter((note) => note.id !== id && (along || note.shared));
  const titles = others.slice(0, NAMED).map(({ title }) => title || t.common.untitled);
  return {
    any: own || others.length > 0,
    own,
    others,
    named: titles.join(", ") + (others.length > NAMED ? "…" : ""),
  };
}
