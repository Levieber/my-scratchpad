import { hasRole, roleTag } from "@/modules/access/domain/roles";
import type { Space } from "@/shared/domain/domain";

// Spaces: any non-deleted note tagged `kind:space`. Pure summary and ordering helpers shared across
// the server, CLI, MCP and PWA.
import { inFences, type Progress, progress } from "./checklist";

/** The tag marking a note as a Space on Home. A bare `#space` is an ordinary tag, no longer a Space. */
export const SPACE_TAG = roleTag("space");

const HEADING = /^\s*#{1,6}\s+/;
const RULE = /^\s*([-*_]\s*){3,}$/;

const stripMarkdown = (line: string) =>
  line
    .replace(/^\s*>\s?/, "")
    .replace(/^\s*([-*+]|\d+[.)])\s+/, "")
    .replace(/^\[[ xX]\]\s+/, "")
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, "$1$2")
    .trim()
    // Last: what wrapped a heading (a list marker, emphasis, a link) is gone only now.
    .replace(/^(#{1,6}\s+)+/, "");

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether `note` carries the `kind:space` tag. */
export const isSpaceNote = (note: { tags: readonly string[] }) => hasRole(note.tags, "space");

/**
 * First non-heading preview line of a Space note's body: skips headings, code fences (including
 * `pad-view` embeds), horizontal rules and a first line that merely repeats `title`.
 */
export function spaceDescription(body: string, title = "", max = 160): string {
  const lines = body.split("\n");
  const fenced = inFences(lines);
  let checkedTitle = false;
  for (let i = 0; i < lines.length; i++) {
    if (fenced[i]) continue;
    const raw = lines[i]!;
    if (!raw.trim() || HEADING.test(raw) || RULE.test(raw)) continue;
    const text = stripMarkdown(raw);
    if (!text) continue;
    if (!checkedTitle) {
      checkedTitle = true;
      if (title.trim() && sameText(text, title)) continue;
    }
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  }
  return "";
}

/** Checklist progress of the Space note itself, or null when it has no tasks. */
export function spaceChecklist(body: string): Progress | null {
  const found = progress(body);
  return found.total > 0 ? found : null;
}

/** Latest activity timestamp across the Space note and its descendants. */
export const latestActivity = (spaceUpdatedAt: string, maxDescendantUpdatedAt: string | null) =>
  maxDescendantUpdatedAt && maxDescendantUpdatedAt > spaceUpdatedAt
    ? maxDescendantUpdatedAt
    : spaceUpdatedAt;

export type SpaceRow = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  updated_at: string;
  pinned: boolean;
  note_count: number;
  max_descendant_updated_at: string | null;
};

/** Builds the API's Space summary from a live `kind:space` note and its descendant rollup. */
export const summarizeSpace = (row: SpaceRow): Space => ({
  id: row.id,
  title: row.title,
  description: spaceDescription(row.body, row.title),
  pinned: row.pinned,
  tags: row.tags,
  note_count: row.note_count,
  last_activity_at: latestActivity(row.updated_at, row.max_descendant_updated_at),
  checklist: spaceChecklist(row.body),
});

/** Pinned spaces first, then most recent activity, with title and id as stable tie-breakers. */
export function compareSpaces(a: Space, b: Space): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  if (a.last_activity_at !== b.last_activity_at)
    return a.last_activity_at > b.last_activity_at ? -1 : 1;
  const byTitle = a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true });
  return byTitle || a.id.localeCompare(b.id);
}

/** Non-mutating sort of spaces in the canonical Home/API order. */
export const sortSpaces = (spaces: readonly Space[]): Space[] => spaces.toSorted(compareSpaces);
