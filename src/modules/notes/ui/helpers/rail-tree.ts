import type { Note } from "@/app/ui/helpers/api";

/** How many of the notes under a page the rail shows: past these, a page is a list to search. */
export const RAIL_CHILDREN = 10;

/**
 * The notes under a page the rail shows, of `notes` in title order: the sub-pages, then the plain
 * notes, ten at most. `kept`, the open note or the page it is somewhere under, is always one of
 * them: past the tenth, it takes the last place.
 */
export function railChildren(notes: readonly Note[], kept?: Note): Note[] {
  const pagesFirst = [
    ...notes.filter((n) => n.subpages > 0),
    ...notes.filter((n) => n.subpages === 0),
  ];
  const shown = pagesFirst.slice(0, RAIL_CHILDREN);
  if (!kept || shown.some((n) => n.id === kept.id)) return shown;
  return [...shown.slice(0, RAIL_CHILDREN - 1), kept];
}
