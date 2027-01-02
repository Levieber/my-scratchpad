// The notes that link to one, once the outbox is sent.
import { noteLinks, sameTitle } from "@/modules/notes/domain/links";
import type { Pending } from "@/modules/offline/ui/helpers/outbox";
import { localNote } from "@/modules/offline/ui/helpers/pending";
import type { Note } from "@/shared/domain/domain";

type Target = Pick<Note, "id" | "title">;

/** The note a title names, by its id (null for none); not `settled` while that is in doubt. */
export type NamedId = { id: string | null; settled: boolean };

/** How `body` links to `target`: by its id, by its title, or not at all. */
export function linksTo(target: Target, body: string) {
  const targets = noteLinks(body).map((l) => l.target);
  if (targets.includes(target.id)) return "id";
  return targets.some((each) => sameTitle(each, target.title)) ? "title" : null;
}

/**
 * The notes linking to `target`, latest first, from those the server said and what waits here. Another
 * note may have its title too, so a link by title counts when `named` says that it is this one.
 */
export function withLinking(
  notes: readonly Note[],
  target: Target,
  pending: readonly Pending[],
  named: NamedId | undefined,
): Note[] {
  const listed = new Set(notes.map((n) => n.id));
  const gone = new Set<string>();
  const fresh: Note[] = [];
  for (const p of pending) {
    if (p.id === target.id) continue;
    const by = p.op === "save" ? linksTo(target, p.fields.body) : null;
    if (p.op === "save" && (by === "id" || (by === "title" && named?.id === target.id))) {
      if (!listed.has(p.id)) fresh.unshift(localNote(p.id, p.fields));
    }
    // In doubt, what the server said of it stays.
    else if (by === null || named?.settled) gone.add(p.id);
  }
  return [...fresh, ...notes.filter((n) => !gone.has(n.id))];
}
