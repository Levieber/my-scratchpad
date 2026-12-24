// How a search's notes can be shown, declared once for the API, the CLI and the PWA. Here rather
// than in domain.ts so the PWA can read it without loading Effect; each layout's options schema is
// in domain.ts (LAYOUT_OPTIONS), keyed by the same names.
//
// Additive only, like the markdown dialect: a new layout, or a new option for one, gets the next
// LAYOUTS_VERSION. Renaming a layout or changing what an option means is a breaking change.

export const LAYOUTS_VERSION = 8;

/** Every layout, in the order a picker shows them. `since` is the LAYOUTS_VERSION that added it. */
export const LAYOUTS = [
  { key: "list", since: 1 },
  { key: "grid", since: 1 },
  { key: "table", since: 1 },
  { key: "board", since: 1 },
  { key: "sections", since: 3 },
  { key: "pages", since: 1 },
] as const;

export type Layout = (typeof LAYOUTS)[number]["key"];

export const LAYOUT_KEYS: readonly Layout[] = LAYOUTS.map((l) => l.key);

/** What a client shows when nothing (no view, no preference) chose a layout. */
export const DEFAULT_LAYOUT: Layout = "list";

export const isLayout = (value: unknown): value is Layout =>
  typeof value === "string" && (LAYOUT_KEYS as readonly string[]).includes(value);

/**
 * The layout a client shows for `chosen` (a view's layout, null when it has none): the
 * preference when nothing was chosen, and the list when it was chosen by a newer app this one
 * doesn't know. `unknown` says so, for a client to tell the person it needs a newer app.
 */
export function shownLayout(
  chosen: string | null | undefined,
  preference: Layout = DEFAULT_LAYOUT,
): { layout: Layout; unknown?: string } {
  if (chosen === null || chosen === undefined) return { layout: preference };
  return isLayout(chosen) ? { layout: chosen } : { layout: "list", unknown: chosen };
}

/** How a highlight rule colours a value (`options.highlight`). */
export const HIGHLIGHT_TONES = ["danger", "warning", "success"] as const;
/** A value as a pill with its label (`chip`), or as coloured text. */
export const HIGHLIGHT_STYLES = ["chip", "text"] as const;
/** The pictures a rule may put before its value: a closed set, so every client can draw them. */
export const HIGHLIGHT_ICONS = ["calendar", "clock", "alert", "check", "flag"] as const;

export type HighlightTone = (typeof HIGHLIGHT_TONES)[number];
export type HighlightStyle = (typeof HIGHLIGHT_STYLES)[number];
export type HighlightIcon = (typeof HIGHLIGHT_ICONS)[number];

/**
 * One rule of `options.highlight` (since v4): `when` is a property comparison as search writes it
 * (`due<today`, `due<=3d`, `amount>1000`), whose property is the value highlighted; `label` is
 * said beside it, so the state isn't colour alone. `style` is a chip unless it says `text`, and
 * `icon` replaces the one a date gets. The first rule a value meets wins.
 */
export type HighlightRule = {
  when: string;
  /** With a formula `when` (`= amount_brl > alert`): the property or formula whose value is coloured. */
  on?: string;
  tone: HighlightTone;
  label: string;
  style?: HighlightStyle;
  icon?: HighlightIcon;
};

const oneOf = <T extends string>(values: readonly T[], value: unknown) =>
  values.find((v) => v === value);

/**
 * The rules a view stores, as far as this version reads them: a rule that lacks a comparison,
 * tone or label is left out, a style or icon it doesn't know (a newer app's) is dropped from it.
 */
export function readHighlightRules(stored: unknown): HighlightRule[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((rule): HighlightRule[] => {
    if (!isObject(rule)) return [];
    const { when, label } = rule;
    const on = typeof rule["on"] === "string" ? rule["on"].trim().toLowerCase() : "";
    const tone = oneOf(HIGHLIGHT_TONES, rule["tone"]);
    if (typeof when !== "string" || !when || typeof label !== "string" || !label || !tone)
      return [];
    const style = oneOf(HIGHLIGHT_STYLES, rule["style"]);
    const icon = oneOf(HIGHLIGHT_ICONS, rule["icon"]);
    if (isFormulaRule(when) && !on) return [];
    return [
      {
        when,
        ...(isFormulaRule(when) && { on }),
        tone,
        label,
        ...(style && { style }),
        ...(icon && { icon }),
      },
    ];
  });
}

/** Whether a rule's `when` is a formula (`= amount_brl > alert`), not a property comparison. */
export const isFormulaRule = (when: string) => when.trim().startsWith("=");

/** The formula of a formula rule, without its leading `=`. */
export const formulaOfRule = (when: string) => when.trim().slice(1).trim();

/**
 * The hidden per-note formulas that decide a view's formula rules, one `_hl<i> = condition` line
 * for each, so the server computes them with the rest and every client reads `computed._hl<i>`.
 */
export const highlightFormulaLines = (rules: readonly HighlightRule[]): string[] =>
  rules.flatMap((rule, i) =>
    isFormulaRule(rule.when) ? [`_hl${i} = ${formulaOfRule(rule.when)}`] : [],
  );

/** The property names a view shows: trimmed, lowercase (as tags are), each once. */
export const readPropertyNames = (stored: unknown): string[] =>
  Array.isArray(stored)
    ? [
        ...new Set(
          stored
            .flatMap((p) => (typeof p === "string" ? [p.trim().toLowerCase()] : []))
            .filter(Boolean),
        ),
      ]
    : [];

/**
 * Whether a note is in the "done" group of a view's grouping (`groupBy`, the default status board
 * when it has none): its `done` column, or a finished checklist. A deadline no longer matters to
 * such a note, so highlight rules skip it.
 */
export function inDoneGroup(
  note: { tags: readonly string[]; progress: { done: number; total: number } },
  groupBy: GroupBy = DEFAULT_GROUP_BY,
): boolean {
  if (groupBy.by === "checklist")
    return note.progress.total > 0 && note.progress.done === note.progress.total;
  const done = groupBy.by === "prefix" ? `${groupBy.prefix}done` : "done";
  return note.tags.includes(done);
}

/**
 * The totals a view shows (`options.totals`, since v5): lines of `Name = formula`
 * (formulas/domain/formula.ts), in order. Lines that aren't text are left out; whether a formula reads is
 * for the formula's own parser to say, where it is shown.
 */
export const readTotalLines = (stored: unknown): string[] =>
  Array.isArray(stored)
    ? stored.flatMap((line) => (typeof line === "string" && line.trim() ? [line.trim()] : []))
    : [];

/**
 * The per-note formulas a view carries (`options.formulas`, since v7): lines of
 * `name = expression` (formulas/domain/formula.ts parses them), like totals'. The values they read by name
 * are the note's own `pad-input` blocks (blocks/domain/components.ts), never a view's option.
 */
export const readFormulaLines = (stored: unknown): string[] => readTotalLines(stored);

/**
 * The table's columns, which are also what a view sorts by (`options.sort.by`, since v6: a column,
 * in every layout, or a property or `abs(<property>)`). The five names are reserved: `updated` is
 * the column, even where notes carry an `updated:` tag.
 */
export const TABLE_COLUMNS = ["title", "tags", "author", "progress", "updated"] as const;

export type TableColumn = (typeof TABLE_COLUMNS)[number];

export const isTableColumn = (value: unknown): value is TableColumn =>
  typeof value === "string" && (TABLE_COLUMNS as readonly string[]).includes(value);

/**
 * The columns a view's table shows besides its properties (`options.tableColumns`, since v4), the
 * title always first; null when the view chose none, which shows them all.
 */
export function readTableColumns(stored: unknown): TableColumn[] | null {
  if (!Array.isArray(stored)) return null;
  const chosen = new Set(stored.filter(isTableColumn));
  return TABLE_COLUMNS.filter((c) => c === "title" || chosen.has(c));
}

/**
 * How a table shows on a phone (`options.tableNarrow`, since v8): the list in its place (the
 * default, as before the option), the table scrolling sideways, or each row stacked into the
 * width there is.
 */
export const TABLE_NARROW = ["list", "scroll", "stacked"] as const;

export type TableNarrow = (typeof TABLE_NARROW)[number];

export const readTableNarrow = (stored: unknown): TableNarrow =>
  oneOf(TABLE_NARROW, stored) ?? "list";

/**
 * How a board makes its columns (`options.groupBy`); see views/ui/helpers/board.ts. `hideNone` (since v2)
 * leaves out the column for notes in none of the others: they still match the view's search.
 */
export type GroupBy =
  /** A column per value of the tags starting with `prefix` (`status:todo`), `columns` first. */
  | { by: "prefix"; prefix: string; columns?: readonly string[]; hideNone?: boolean }
  /** A column per tag, in this order. */
  | { by: "tags"; tags: readonly string[]; hideNone?: boolean }
  /** By the note's checklist: no tasks, to do, under way, done. Read from the body, so fixed. */
  | { by: "checklist" }
  /**
   * A group per month of a date property (since v5), newest first; the notes without one are the
   * "No date" group, which `hideNone` leaves out. Read from the date, so not moved by hand.
   */
  | { by: "month"; property: string; hideNone?: boolean };

/**
 * A group's own rules (`options.groups`, keyed by the group: a column's key on a board, such as
 * `doing` or a tag), shared by the board and Sections (since v3). `limit` is how many it should
 * hold: passing it is shown, never refused. `latest` shows only that many of its notes, the
 * latest updated, with a way to the rest.
 */
export type GroupRules = { limit?: number; latest?: number };

/** What a board can make a row of (`options.rowsBy`, since v3): one per Space, under Space=All. */
export const ROWS_BY = ["space"] as const;

export type RowsBy = (typeof ROWS_BY)[number];

/**
 * `patch` applied to `target` as a JSON Merge Patch (RFC 7396): objects merge key by key, null
 * removes a key, anything else replaces. A view's options are edited this way, so a client that
 * sends only what it changed never removes options it doesn't know.
 */
export function mergePatch(target: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;
  const merged: Record<string, unknown> = isObject(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch))
    if (value === null) delete merged[key];
    else merged[key] = mergePatch(merged[key], value);
  return merged;
}

/**
 * What a board shows when its view chose nothing: status by tag. A `status:` board that names no
 * columns of its own (a pad-view block's `group: status`) gets these too.
 */
export const DEFAULT_GROUP_BY = {
  by: "prefix",
  prefix: "status:",
  columns: ["todo", "doing", "later", "done"],
} as const satisfies GroupBy;

/**
 * A view's options with `patch` applied, as the server stores them and every client shows them:
 * RFC 7396 (mergePatch), but a `groupBy` that names its `by` keeps only the keys it sends, as
 * Kubernetes' `retainKeys` does. A grouping takes one of several shapes (GroupBy), which a plain
 * merge would mix: the old shape's `prefix`, `columns` or `hideNone` would survive into the new.
 * Without `by` it merges like anything else, over the default grouping when there was none, so
 * `{ groupBy: { hideNone: true } }` means the same on every view. `sort` has one shape, so it
 * merges: what a newer app added to it survives a re-sort, and a client sends `desc` to change it.
 */
export function mergeViewOptions(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const merged = mergePatch(current, patch) as Record<string, unknown>;
  const grouping = patch["groupBy"];
  if (isObject(grouping))
    if (typeof grouping["by"] === "string") merged["groupBy"] = mergePatch({}, grouping);
    else if (!isObject(current["groupBy"]))
      merged["groupBy"] = mergePatch(DEFAULT_GROUP_BY, grouping);
  return merged;
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
