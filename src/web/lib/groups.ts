// What a Board's columns and the Sections' groups share beyond their notes: each group's
// rules (at most so many notes, show only the latest), the search that opens one group whole, and
// the Spaces the notes sit in, for the Space track and a board's lanes. Pure, so tested without React.
import {
  type GroupBy,
  type GroupRules,
  isObject,
  isTableColumn,
  ROWS_BY,
  type RowsBy,
} from "@/shared/layouts";
import type { Note } from "@/web/lib/api";
import { type Column, columnsOf } from "@/web/lib/board";
import { locale, t } from "@/web/lib/lang";
import { tableValue } from "@/web/lib/listing";

const count = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);

/** A view's `options.groups`, by group, keeping only the rules this app can apply. */
export function readGroupRules(value: unknown): Record<string, GroupRules> {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([group, rules]) => {
      if (!isObject(rules)) return [];
      const limit = count(rules["limit"]);
      const latest = count(rules["latest"]);
      if (!limit && !latest) return [];
      return [[group.toLowerCase(), { ...(limit && { limit }), ...(latest && { latest }) }]];
    }),
  );
}

/** The groups a grouping declares, for the Columns picker's rules: not the one for notes in none. */
export const groupsOf = (g: GroupBy) =>
  columnsOf([], g)
    .filter((c) => c.key !== "" && (g.by === "checklist" || c.tag))
    .map(({ key, label }) => ({ key, label }));

/** What the picker's fields hold for each group's rules: text, as typed. */
export type RulesDraft = Record<string, { limit: string; latest: string }>;

export const draftOf = (rules: Record<string, GroupRules>): RulesDraft =>
  Object.fromEntries(
    Object.entries(rules).map(([k, r]) => [
      k,
      { limit: r.limit ? String(r.limit) : "", latest: r.latest ? String(r.latest) : "" },
    ]),
  );

/** The rules typed: whole counts above 0; a group with neither is left out. */
export const rulesFromDraft = (draft: RulesDraft) =>
  readGroupRules(
    Object.fromEntries(
      Object.entries(draft).map(([k, d]) => [
        k,
        { limit: Number(d.limit.trim() || NaN), latest: Number(d.latest.trim() || NaN) },
      ]),
    ),
  );

/**
 * The `options.groups` change that turns `previous` into `next`. The server merges it group by
 * group (RFC 7396), so a group or a rule left out of `next` is sent as null to take it away;
 * sending `next` alone would keep it. Null when no rule is left.
 */
export function rulesPatch(
  previous: Record<string, GroupRules>,
  next: Record<string, GroupRules>,
): Record<string, { limit: number | null; latest: number | null } | null> | null {
  if (!Object.keys(next).length) return null;
  const removed = Object.keys(previous).filter((k) => !(k in next));
  return Object.fromEntries([
    ...removed.map((k) => [k, null] as const),
    ...Object.entries(next).map(
      ([k, r]) => [k, { limit: r.limit ?? null, latest: r.latest ?? null }] as const,
    ),
  ]);
}

/** `q` narrowed to one month of a date property (nothing for "No date": no search says it). */
const monthSearch = (q: string, property: string, column: Column) => {
  if (!column.key) return null;
  const last = new Date(Date.UTC(Number(column.key.slice(0, 4)), Number(column.key.slice(5)), 0));
  return [
    q.trim(),
    `#${property}>=${column.key}-01`,
    `#${property}<=${column.key}-${String(last.getUTCDate()).padStart(2, "0")}`,
  ]
    .filter(Boolean)
    .join(" ");
};

/** A board's `options.rowsBy`, if this app knows it. */
export const readRowsBy = (value: unknown): RowsBy | null =>
  ROWS_BY.find((r) => r === value) ?? null;

/** The rules for `column`, named by its value (`doing` for `#status:doing`). */
export const rulesFor = (groups: Record<string, GroupRules>, column: Column): GroupRules =>
  groups[column.key.toLowerCase()] ?? {};

/** How many notes past its limit a group holds: said, never enforced. */
export const overLimit = ({ notes, rules }: Pick<Group, "notes" | "rules">) =>
  Math.max(0, notes.length - (rules.limit ?? Infinity));

const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * A group's notes in order: by the view's sort (`options.sort`, the table's) when this app can
 * read it, then pinned first, then the latest change. Applied to the notes before they are
 * grouped, so every group keeps it.
 */
export function inGroupOrder(notes: readonly Note[], sort: unknown, pinned: ReadonlySet<string>) {
  const by = isObject(sort) && isTableColumn(sort["by"]) ? sort["by"] : null;
  const turn = isObject(sort) && sort["desc"] === true ? -1 : 1;
  return notes.toSorted(
    (a, b) =>
      (by ? turn * compare(tableValue(a, by), tableValue(b, by)) : 0) ||
      Number(pinned.has(b.id)) - Number(pinned.has(a.id)) ||
      b.updated_at.localeCompare(a.updated_at),
  );
}

/** The notes a group shows, in its order: all, or with `latest` only the most recently changed. */
export function latestOf(column: Column, rules: GroupRules): Note[] {
  if (rules.latest === undefined) return column.notes;
  const latest = new Set(
    column.notes
      .toSorted((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, rules.latest),
  );
  return column.notes.filter((n) => latest.has(n));
}

/** A column with its rules, and the notes it shows under them. */
export type Group = Column & { rules: GroupRules; shown: Note[] };

export function groupOf(column: Column, groups: Record<string, GroupRules>): Group {
  const rules = rulesFor(groups, column);
  return { ...column, rules, shown: latestOf(column, rules) };
}

/**
 * `q` narrowed to `column`'s notes, to open the group whole: its tag, or none of the groups' tags.
 * Null for the checklist, whose groups come from checkboxes that no search names.
 */
export function groupSearch(q: string, g: GroupBy, column: Column): string | null {
  if (g.by === "checklist") return null;
  if (g.by === "month") return monthSearch(q, g.property, column);
  const narrowing = column.tag
    ? [`#${column.tag}`]
    : g.by === "prefix"
      ? [`-#${g.prefix}*`]
      : g.tags.map((x) => `-#${x}`);
  return [q.trim(), ...narrowing].filter(Boolean).join(" ");
}

export const NO_SPACE = t.notes.noSpace;
const nameOf = (names: ReadonlyMap<string, string>, id: string) => names.get(id) || t.notes.aSpace;
const byLabel = (a: { label: string }, b: { label: string }) =>
  a.label.localeCompare(b.label, locale);

/** A board's lanes: a row per Space, by name, then the notes in none. */
export function lanesOf(notes: readonly Note[], names: ReadonlyMap<string, string>) {
  const lanes = Map.groupBy(notes, (n) => n.space_id ?? "none");
  const spaces = [...lanes]
    .filter(([key]) => key !== "none")
    .map(([key, held]) => ({ key, label: nameOf(names, key), notes: held }))
    .toSorted(byLabel);
  const none = lanes.get("none");
  return none ? [...spaces, { key: "none", label: NO_SPACE, notes: none }] : spaces;
}

/**
 * What the Space track offers for the notes a search holds (in every Space): each of their
 * Spaces by name, and whether any is in none. Null when there is nothing to choose between; the
 * Space chosen stays a choice even when the search no longer holds it, so it can be undone.
 * `everyNote`: no search, so every Space is one, whichever of the notes have loaded.
 */
export function spaceChoices(
  notes: readonly Note[],
  names: ReadonlyMap<string, string>,
  chosen: string | null,
  everyNote = false,
) {
  const ids = new Set(notes.flatMap((n) => (n.space_id ? [n.space_id] : [])));
  if (everyNote) for (const id of names.keys()) ids.add(id);
  if (chosen && chosen !== "none") ids.add(chosen);
  const none = chosen === "none" || notes.some((n) => !n.space_id);
  if (!chosen && ids.size + (none ? 1 : 0) < 2) return null;
  const spaces = [...ids].map((id) => ({ id, label: nameOf(names, id) })).toSorted(byLabel);
  return { spaces, none };
}
