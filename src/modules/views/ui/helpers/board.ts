import type { Note } from "@/app/ui/helpers/api";
// How a board makes its columns from notes, and what moving a note to one does to its tags. Pure,
// so tested without React; the columns are tags (or the checklist), never fields of their own, so
// notes, the API and an export stay as they are.
import { groupRows } from "@/modules/formulas/domain/formula";
import { DEFAULT_GROUP_BY, type GroupBy, isObject } from "@/modules/views/domain/layouts";
import { locale, t } from "@/shared/ui/helpers/lang";

const STATUS = "status:";

export type Column = {
  key: string;
  label: string;
  notes: Note[];
  /** The tag a note moved here gets; null for the "none" column, which takes them away. */
  tag: string | null;
};

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s) => typeof s === "string") : null);

/** A view's `options.groupBy`, if this app can read it; otherwise the default. */
export function readGroupBy(value: unknown): GroupBy {
  if (!isObject(value)) return DEFAULT_GROUP_BY;
  const columns = strings(value["columns"]);
  const tags = strings(value["tags"]);
  const hidden = value["hideNone"] === true && { hideNone: true };
  if (value["by"] === "prefix" && typeof value["prefix"] === "string" && value["prefix"]) {
    const prefix = value["prefix"];
    const chosen = columns ?? (prefix === STATUS ? DEFAULT_GROUP_BY.columns : null);
    return { by: "prefix", prefix, ...(chosen && { columns: chosen }), ...hidden };
  }
  if (value["by"] === "tags" && tags) return { by: "tags", tags, ...hidden };
  if (value["by"] === "checklist") return { by: "checklist" };
  if (value["by"] === "month" && typeof value["property"] === "string" && value["property"])
    return { by: "month", property: value["property"].toLowerCase(), ...hidden };
  return DEFAULT_GROUP_BY;
}

/** Whether moving a note between columns means anything: the checklist is the body's to say. */
export const movable = (g: GroupBy) => g.by !== "checklist" && g.by !== "month";

const NONE = "";

const CHECKLIST = [
  { key: "none", label: t.groups.noTasks, has: (n: Note) => n.progress.total === 0 },
  {
    key: "todo",
    label: t.groups.toDo,
    has: (n: Note) => n.progress.total > 0 && n.progress.done === 0,
  },
  {
    key: "doing",
    label: t.groups.underWay,
    has: (n: Note) => n.progress.done > 0 && n.progress.done < n.progress.total,
  },
  {
    key: "done",
    label: t.groups.done,
    has: (n: Note) => n.progress.total > 0 && n.progress.done === n.progress.total,
  },
];

/**
 * The board's columns, in order, each with its notes in the order given. With a prefix, the
 * declared columns come first (shown even when empty, so there is somewhere to move a note to),
 * then any other value in use, alphabetically. A note goes in the first column it qualifies for,
 * so one with two statuses shows once. The "none" column comes last, unless `hideNone` leaves it
 * out: its notes are then on no column, though they still match the search (and the list shows
 * them).
 */
export function columnsOf(notes: readonly Note[], g: GroupBy): Column[] {
  if (g.by === "checklist")
    return CHECKLIST.map(({ key, label, has }) => ({
      key,
      label,
      notes: notes.filter(has),
      tag: null,
    }));

  if (g.by === "month") return monthColumns(notes, g);

  const values =
    g.by === "prefix"
      ? unique([
          ...(g.columns ?? []),
          ...notes
            .flatMap((n) => n.tags.filter((x) => x.startsWith(g.prefix)))
            .map((x) => x.slice(g.prefix.length))
            .filter(Boolean)
            .toSorted(),
        ])
      : unique(g.tags);
  const tagOf = (value: string) => (g.by === "prefix" ? g.prefix + value : value);
  const columns: Column[] = values.map((value) => ({
    key: value,
    label: labelOf(value),
    notes: [],
    tag: tagOf(value),
  }));
  const none: Column = { key: NONE, label: noneLabel(g), notes: [], tag: null };
  for (const n of notes) (columns.find((c) => n.tags.includes(c.tag!)) ?? none).notes.push(n);
  return g.hideNone ? columns : [...columns, none];
}

/** A month's columns: each month a note's date falls in, newest first, then "No date". */
function monthColumns(notes: readonly Note[], g: Extract<GroupBy, { by: "month" }>): Column[] {
  const columns = groupRows(notes, { by: "month", property: g.property }).map(
    ({ key, rows }): Column => ({
      key: key ?? NONE,
      label: key ? monthLabel(key) : t.groups.noDate,
      notes: rows,
      tag: null,
    }),
  );
  return g.hideNone ? columns.filter((c) => c.key !== NONE) : columns;
}

/** `2026-03` as "March 2026", in the app's language. */
const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const unique = (values: readonly string[]) => [...new Set(values)];

// A column says its tag's value as a heading does, first letter up (`todo` is "Todo"), like the
// columns pad names itself ("No status", "Under way"); the tag stays as it is written.
const labelOf = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** The heading of the column for notes in none of the others ("No status"). */
export const noneLabel = (g: GroupBy) =>
  g.by === "prefix"
    ? t.groups.noValue(g.prefix.replace(/[:/=-]+$/, ""))
    : g.by === "month"
      ? t.groups.noDate
      : t.groups.noneOfThese;

/**
 * A note's tags once moved to `column`: the tags that placed it in a column go, and the column's
 * own comes in. Every other tag stays where it was.
 */
export function movedTags(tags: readonly string[], g: GroupBy, column: Column): string[] {
  const kept = tags.filter((x) => !isGrouping(g, x));
  return column.tag ? [...kept, column.tag] : kept;
}

/** Whether `tag` is one that puts a note in a column (which a card needn't repeat). */
export const isGrouping = (g: GroupBy, tag: string) =>
  g.by === "prefix" ? tag.startsWith(g.prefix) : g.by === "tags" && g.tags.includes(tag);

/** The column `note` is in. */
export const columnOf = (columns: readonly Column[], id: string) =>
  columns.find((c) => c.notes.some((n) => n.id === id));
