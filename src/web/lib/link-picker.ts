import { titleKey } from "@/modules/notes/domain/links";
// Pure helpers for note-link pickers: title-first ranking, disambiguating context,
// search query construction, and CaretList keyboard stepping.
import type { Note } from "@/shared/domain/domain";

/** Maximum ranked matches shown in inline `[[` suggestions and the Insert Link dialog. */
export const LINK_CHOICE_LIMIT = 50;

/** Candidate pool requested from `/api/notes` before ranking title matches first. */
export const LINK_FETCH_LIMIT = 100;

/** How many options PageUp/PageDown jumps in `CaretList`. */
export const CARET_PAGE_STEP = 6;

export type NoteLinkContext = {
  /** Disambiguating container: Space and/or parent page, never duplicating when they are the same. */
  place: string | null;
  tags: readonly string[];
};

const rankTier = (title: string, query: string): number => {
  const key = titleKey(title);
  if (key === query) return 0;
  if (key.startsWith(query)) return 1;
  if (key.includes(query)) return 2;
  return 3;
};

/**
 * Ranks candidate notes for linking: exact title, then title prefix, then title substring, then
 * body/other matches, keeping each tier's original order. Excludes `excludeId` (the note being
 * written) and caps at `limit` when given.
 */
export function rankLinkChoices<T extends { id: string; title: string }>(
  notes: readonly T[],
  query: string,
  excludeId?: string,
  limit?: number,
): T[] {
  const eligible = excludeId ? notes.filter((n) => n.id !== excludeId) : [...notes];
  const q = titleKey(query);
  const ordered = q
    ? eligible.toSorted((a, b) => rankTier(a.title, q) - rankTier(b.title, q))
    : eligible;
  return limit === undefined ? ordered : ordered.slice(0, limit);
}

/**
 * Secondary context for a note in a link picker: its Space and/or parent page (omitting self when
 * the note is itself a Space, and deduplicating when the parent is the Space) plus its tags.
 */
export function noteLinkContext(
  note: Pick<Note, "id" | "parent_id" | "space_id" | "tags">,
  parentTitles: ReadonlyMap<string, string>,
  spaceNames: ReadonlyMap<string, string>,
): NoteLinkContext {
  const parentTitle = note.parent_id ? (parentTitles.get(note.parent_id) ?? null) : null;
  const spaceTitle =
    note.space_id && note.space_id !== note.id ? (spaceNames.get(note.space_id) ?? null) : null;
  const place =
    spaceTitle && parentTitle && spaceTitle !== parentTitle
      ? `${spaceTitle} / ${parentTitle}`
      : (parentTitle ?? spaceTitle);
  return { place, tags: note.tags };
}

/** Combines free-text search and selected tag filters into a `GET /api/notes?q=` query string. */
export function buildNoteLinkQuery(text: string, tags: readonly string[]): string {
  const trimmed = text.trim();
  const tagTokens = tags.map((tag) => `#${tag}`);
  return [trimmed, ...tagTokens].filter(Boolean).join(" ");
}

export type CaretNavKey = "ArrowDown" | "ArrowUp" | "PageDown" | "PageUp";

/**
 * Next highlighted index for `CaretList` navigation. Indices `0..itemCount - 1` address options;
 * when `hasFooter` is true, index `itemCount` addresses the footer action ("Browse all…").
 */
export function stepCaretIndex(
  active: number,
  key: CaretNavKey,
  itemCount: number,
  hasFooter: boolean,
): number {
  const total = itemCount + (hasFooter ? 1 : 0);
  if (total <= 0) return 0;
  const clamped = Math.max(0, Math.min(active, total - 1));
  switch (key) {
    case "ArrowDown":
      return (clamped + 1) % total;
    case "ArrowUp":
      return (clamped - 1 + total) % total;
    case "PageDown": {
      if (itemCount === 0) return 0;
      const lastOption = itemCount - 1;
      if (clamped < lastOption) return Math.min(lastOption, clamped + CARET_PAGE_STEP);
      return hasFooter ? itemCount : lastOption;
    }
    case "PageUp":
      return Math.max(0, clamped - CARET_PAGE_STEP);
    default:
      return key satisfies never;
  }
}
