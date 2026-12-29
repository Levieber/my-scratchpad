import type { Tag } from "@/app/ui/helpers/api";
import { chosenTimeZone, timeZone } from "@/app/ui/helpers/time-zone";
import { COMPONENT_NAMES } from "@/modules/blocks/domain/components";
// Pure helpers behind the note list, kept apart from React so they can be tested directly.
import { unclosedFence } from "@/modules/notes/domain/checklist";
import type { Note } from "@/shared/domain/domain";
import { dayIn } from "@/shared/domain/time-zone";
import { addDays } from "@/shared/ui/helpers/calendar";
import { locale, t } from "@/shared/ui/helpers/lang";

const stripLine = (line: string) =>
  line
    .replace(/^\s*(#{1,6}\s+|>\s?)/, "")
    .replace(/^\s*([-*+]|\d+[.)])\s+/, "")
    .replace(/^\[[ xX]\]\s+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, "$1$2")
    .trim();

// Kept by zone, as a long list writes a date for each of its notes, and making a formatter costs far
// more than using one. The device's own zone needs none, and can change while the app is open.
const formatters = new Map<string, { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat }>();
function formattersOf(zone: string) {
  let known = formatters.get(zone);
  if (!known) {
    const day = { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" } as const;
    known = {
      day: new Intl.DateTimeFormat(locale, day),
      time: new Intl.DateTimeFormat(locale, {
        ...day,
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      }),
    };
    formatters.set(zone, known);
  }
  return known;
}

/** The day and time of `iso` in the zone chosen in Settings, as the app's language writes them. */
export function dateTime(iso: string) {
  const zone = chosenTimeZone.get();
  const at = new Date(iso);
  return zone ? formattersOf(zone).time.format(at) : at.toLocaleString(locale);
}

function dateOf(iso: string) {
  const zone = chosenTimeZone.get();
  const at = new Date(iso);
  return zone ? formattersOf(zone).day.format(at) : at.toLocaleDateString(locale);
}

/** How long ago `iso` was, briefly; a date once it's more than a day. */
export const ago = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return t.time.justNow;
  if (s < 3600) return t.time.minutesAgo(Math.floor(s / 60));
  if (s < 86400) return t.time.hoursAgo(Math.floor(s / 3600));
  return dateOf(iso);
};

/** How many whole days remain until `iso` (rounding up); "gone today" once reached. */
export const daysLeft = (iso: string, now = Date.now()) => {
  const days = Math.ceil((Date.parse(iso) - now) / 86_400_000);
  return days <= 0 ? t.time.goneToday : t.time.daysLeft(days);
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

// Component blocks say what to show, not prose to read: a one-line glimpse skips every registered one.
const COMPONENT_BLOCK = new RegExp(
  `^\\s*\`\`\`(?:${COMPONENT_NAMES.join("|")})\\b[^\\n]*\\n[\\s\\S]*?^\\s*\`\`\`\\s*$`,
  "gm",
);
const withoutEmbeds = (body: string) => body.replace(COMPONENT_BLOCK, "");

/**
 * The start of a note's body, for a card to render: without a first line repeating the title, at
 * most `lines` lines, and never stopping inside a code fence (the rest would read as code).
 */
export function cardBody(note: Note, lines = 12): string {
  const all = note.body.split("\n");
  let start = all.findIndex((l) => l.trim() !== "");
  if (start === -1) return "";
  if (same(stripLine(all[start]!), note.title)) start++;
  // A rule that isn't first in the note opens no front matter: the line above it stays, to say so.
  const above = start > 0 ? [""] : [];
  const kept = [...above, ...all.slice(start, start + lines)];
  const shown = kept
    .slice(above.length, unclosedFence(kept) ?? kept.length)
    .join("\n")
    .replace(/^(?:[^\S\n]*\n)+/, "")
    .split("\n");
  // Without the indent they share, and not without the first line's alone: the items beside it
  // would look nested in it.
  const [first = "", ...rest] = shown.filter((line) => line.trim());
  let shared = /^[ \t]*/.exec(first)![0];
  for (const line of rest) while (!line.startsWith(shared)) shared = shared.slice(0, -1);
  const [top = "", ...below] = shown.map((line) => line.slice(shared.length));
  const isItem = /^\s*(?:[-*+]|\d+[.)])\s/.test(top);
  const card = [isItem ? top : top.trimStart(), ...below].join("\n").trimEnd();
  // A rule that wasn't first in the note would make front matter of what follows, which isn't shown.
  return start > 0 && card.startsWith("---") ? `\n${card}` : card;
}

export type Group = { label: string; notes: Note[] };

/** Splits what comes latest first into labelled sections, by when each was (`at`, an ISO time). */
export function byAge<T>(items: readonly T[], at: (item: T) => string, now = Date.now()) {
  const zone = timeZone();
  const today = dayIn(zone, now);
  const week = addDays(today, -6);
  const groups: { label: string; items: T[] }[] = [
    { label: t.time.today, items: [] },
    { label: t.time.previousWeek, items: [] },
    { label: t.time.earlier, items: [] },
  ];
  for (const item of items) {
    const day = dayIn(zone, Date.parse(at(item)));
    const i = day >= today ? 0 : day >= week ? 1 : 2;
    groups[i]!.items.push(item);
  }
  return groups.filter((g) => g.items.length);
}

/** Splits the API's order (most recently updated first) into labelled sections. */
export const groupNotes = (notes: Note[], now = Date.now()): Group[] =>
  byAge(notes, (n) => n.updated_at, now).map(({ label, items }) => ({ label, notes: items }));

/**
 * The first `limit` items (the API sorts tags by use), plus the selected ones wherever they rank:
 * what a row of chips shows before the rest goes behind a "more".
 */
export function visibleFirst<T>(items: T[], limit: number, selected: (item: T) => boolean): T[] {
  return [...items.slice(0, limit), ...items.slice(limit).filter(selected)];
}

/** A property's value written as a tag (`due:2026-12-01`, `status:doing`), not a tag as such. */
export const isPropertyTag = (tag: string) => tag.includes(":");

/**
 * The tags worth a chip, most used first: those selected wherever they rank, then plain tags. A
 * property's value (`due:2026-12-01`) is chosen in the Properties control and the tag picker, not
 * offered as a chip, since each distinct one would be a chip of its own.
 */
export function chipTags<T extends { tag: string }>(
  tags: readonly T[],
  selected: readonly string[],
  cap = 16,
): T[] {
  return [
    ...tags.filter((x) => selected.includes(x.tag)),
    ...tags.filter((x) => !selected.includes(x.tag) && !isPropertyTag(x.tag)).slice(0, cap),
  ];
}

/** How many widths fit `room`, side by side with `gap` between, in order. */
export function fitCount(widths: readonly number[], room: number, gap: number): number {
  let used = 0;
  let n = 0;
  for (const w of widths) {
    const next = used + (n ? gap : 0) + w;
    if (next > room) break;
    used = next;
    n++;
  }
  return n;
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
  const typed = text.trim().toLowerCase();
  if (!typed) return items;
  const at = (item: T) => nameOf(item).toLowerCase().indexOf(typed);
  return [...items.filter((x) => at(x) === 0), ...items.filter((x) => at(x) > 0)];
}

/** The tags holding `text` (a leading `#` is the tag's mark), the API's order kept: most used first. */
export const matchTags = (tags: readonly Tag[], text: string) =>
  matching(tags, text.trim().replace(/^#/, ""), (x) => x.tag);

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
