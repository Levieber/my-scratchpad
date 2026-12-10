// A shared note as its page shows it: where each link leads, whether anything is left out, and
// its embedded views' notes as the layouts take them.
import type { SharedListedNote, SharedNote } from "@/shared/domain";
import { noteLinks } from "@/shared/links";
import type { Listed } from "@/web/hooks/listed.hook";

/** The page each `[[target]]` leads to; a target that isn't here leads nowhere. */
export const linkPaths = (note: SharedNote) =>
  new Map(note.links.map((l) => [l.target, l.path] as const));

/**
 * Whether the page leaves something out that its owner could share: a link that leads nowhere, or
 * an embedded view showing no note. A view that shows some notes says nothing of the others, so
 * it doesn't count: the page never tells how many there were.
 */
export function leavesOut(note: SharedNote) {
  const paths = linkPaths(note);
  return (
    noteLinks(note.body).some((l) => !paths.has(l.target)) ||
    note.embeds.some((e) => e.notes.length === 0)
  );
}

/**
 * What a shared note's embedded view shows, as the layouts take it: its notes as notes, each known
 * by its page (`id`), with no author or place, and nothing more to load.
 */
export const sharedListed = (notes: readonly SharedListedNote[]): Listed => ({
  top: [],
  rest: notes.map(({ path, ...n }) => ({
    ...n,
    id: path,
    author: "",
    created_at: n.updated_at,
    parent_id: null,
    subpages: 0,
    space_id: null,
  })),
  searching: true,
  canLoadMore: false,
  loadMore: () => {},
  loading: false,
  currentId: undefined,
});
