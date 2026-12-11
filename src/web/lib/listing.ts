// Pure helpers behind the note list, kept apart from React so they can be tested directly.
import { unclosedFence } from "@/shared/checklist";
import type { Note } from "@/shared/domain";
import { EMBED_LANG } from "@/shared/embeds";
import type { TableColumn } from "@/shared/layouts";

import type { Tag } from "./api";

const stripLine = (line: string) =>
  line
    .replace(/^\s*(#{1,6}\s+|>\s?)/, "")
    .replace(/^\s*([-*+]|\d+[.)])\s+/, "")
    .replace(/^\[[ xX]\]\s+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, "$1$2")
    .trim();

/** `n` with its noun: "1 page", "3 pages". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** How long ago `iso` was, briefly; a date once it's more than a day. */
export const ago = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
};

/** How many whole days remain until `iso` (rounding up); "gone today" once reached. */
export const daysLeft = (iso: string, now = Date.now()) => {
  const days = Math.ceil((Date.parse(iso) - now) / 86_400_000);
  return days <= 0 ? "gone today" : `${plural(days, "day", "days")} left`;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The note's body as one line of plain text for the list. Agents often start the body with the
 * title again, which would spend the preview repeating what the list already shows.
 */
export function preview(note: Note, max = 240): string {
  const lines = withoutEmbeds(note.body)
    .split("\n")
    .filter((l) => !/^\s*```/.test(l))
    .map(stripLine)
    .filter(Boolean);
  if (lines[0] && same(lines[0], note.title)) lines.shift();
  const text = lines.join(" · ");
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

// An embedded view's lines say what to show, not anything to read: a one-line glimpse skips them.
const EMBED_BLOCK = new RegExp(
  `^\\s*\`\`\`${EMBED_LANG}\\b[^\\n]*\\n[\\s\\S]*?^\\s*\`\`\`\\s*$`,
  "gm",
);
const withoutEmbeds = (body: string) => body.replace(EMBED_BLOCK, "");

/**
 * The start of a note's body, for a card to render: without a first line repeating the title, at
 * most `lines` lines, and never stopping inside a code fence (the rest would read as code).
 */
export function cardBody(note: Note, lines = 12): string {
  const all = note.body.split("\n");
  let start = all.findIndex((l) => l.trim() !== "");
  if (start === -1) return "";
  if (same(stripLine(all[start]!), note.title)) start++;
  const kept = all.slice(start, start + lines);
  return kept
    .slice(0, unclosedFence(kept) ?? kept.length)
    .join("\n")
    .trim();
}

/**
 * What the table sorts a note by in `column`. Progress is the share done, and a note without
 * tasks sorts below one with none done.
 */
export function tableValue(n: Note, column: TableColumn): string | number {
  switch (column) {
    case "title":
      return n.title.toLowerCase();
    case "tags":
      return n.tags.join(" ");
    case "progress":
      return n.progress.total ? n.progress.done / n.progress.total : -1;
    case "updated":
      return n.updated_at;
    case "author":
      return n.author;
    default:
      return column satisfies never;
  }
}

export type Group = { label: string; notes: Note[] };

/** Splits what comes latest first into labelled sections, by when each was (`at`, an ISO time). */
export function byAge<T>(items: readonly T[], at: (item: T) => string, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const week = today - 6 * 86_400_000;
  const groups: { label: string; items: T[] }[] = [
    { label: "Today", items: [] },
    { label: "Previous 7 days", items: [] },
    { label: "Earlier", items: [] },
  ];
  for (const item of items) {
    const t = Date.parse(at(item));
    const i = t >= today ? 0 : t >= week ? 1 : 2;
    groups[i]!.items.push(item);
  }
  return groups.filter((g) => g.items.length);
}

/** Splits the API's order (most recently updated first) into labelled sections. */
export const groupNotes = (notes: Note[], now = new Date()): Group[] =>
  byAge(notes, (n) => n.updated_at, now).map(({ label, items }) => ({ label, notes: items }));

/**
 * The first `limit` items (the API sorts tags by use), plus the selected ones wherever they rank:
 * what a row of chips shows before the rest goes behind a "more".
 */
export function visibleFirst<T>(items: T[], limit: number, selected: (item: T) => boolean): T[] {
  return [...items.slice(0, limit), ...items.slice(limit).filter(selected)];
}

/**
 * The items whose name holds `text`, whatever its case: those starting with it first, each part
 * keeping the order it came in.
 */
export function matching<T>(
  items: readonly T[],
  text: string,
  nameOf: (item: T) => string,
): readonly T[] {
  const t = text.trim().toLowerCase();
  if (!t) return items;
  const at = (item: T) => nameOf(item).toLowerCase().indexOf(t);
  return [...items.filter((x) => at(x) === 0), ...items.filter((x) => at(x) > 0)];
}

/** The tags holding `text` (a leading `#` is the tag's mark), the API's order kept: most used first. */
export const matchTags = (tags: readonly Tag[], text: string) =>
  matching(tags, text.trim().replace(/^#/, ""), (t) => t.tag);

/** The one value a toggle group's change pressed or released: in one list and not the other. */
export const toggled = <T>(before: readonly T[], after: readonly T[]): T | undefined =>
  after.find((v) => !before.includes(v)) ?? before.find((v) => !after.includes(v));

/**
 * The pages the notes are under, once each, but `here` (the note they are shown in): what their
 * rows and cards name.
 */
export const parentsOf = (notes: readonly Note[], here?: string) => [
  ...new Set(notes.flatMap((n) => (n.parent_id && n.parent_id !== here ? [n.parent_id] : []))),
];
