// A view embedded in a note: a fenced block whose info string is `pad-view`, holding `key: value`
// lines. Pad's markdown extension (blocks/domain/markdown.ts): anywhere it isn't understood it is a code
// block, so it reads as the text it is.
//
//   ```pad-view
//   query: #todo -#reference
//   layout: board
//   group: status:
//   columns: todo, doing, later, done
//   none: hide
//   sort: updated desc
//   rows: space
//   limit: 10, doing=2
//   latest: done=10
//   ```
//
// Versioned on the fence (`pad-view` is version 1, `pad-view v2` the next): a reader shows a
// version it doesn't know as text. Keys it doesn't know are left out, so a version only grows:
// `group:` and `columns:` came later to version 1 (dialect v4, blocks/domain/markdown.ts), `none:` and
// `sort:` later still (v5), then `rows:`, `latest:` and a group's `limit:` (v6); a reader without
// them shows what its view keeps. One without a group's `limit:` reads a `limit:` holding one
// as no number, so it shows its default count rather than the block's own.
//
// A block sets every view option a view can (docs/clients.md, View options); test/clients.test.ts
// fails when a new option has no key here.

import {
  type GroupRules,
  type HighlightRule,
  isTableColumn,
  type TableColumn,
  type TableNarrow,
} from "@/modules/views/domain/layouts";

/** The newest version of the v1 key-value block this helper reads. */
export const EMBED_VERSION = 1;

/** The most notes an embedded view shows, and how many when it doesn't say. */
export const EMBED_LIMITS = { most: 50, default: 10 } as const;

export type Embed = {
  /** A search, operators included (search/domain/query.ts), or… */
  query?: string;
  /** …a saved view by name, its search and layout. */
  view?: string;
  layout?: string;
  limit: number;
  /** How a board groups (`embedOptions`): a tag prefix, `tags` or `checklist`. */
  group?: string;
  /** The board's columns in order: the prefix's values, or the tags. */
  columns?: string[];
  /** Whether a board shows its column for notes in none of the others (`groupBy.hideNone`). */
  none?: "hide" | "show";
  /**
   * The order (`options.sort`): a column, or in a TOML block a property or `abs(<property>)`, and
   * `desc` after it to run backwards.
   */
  sort?: { by: string; desc: boolean };
  /** A board's rows (`rowsBy`): one per Space, or `none` to take its view's away. */
  rows?: "space" | "none";
  /** Each group's rules (`groups`): from `limit: <group>=<n>` and `latest: <group>=<n>`. */
  groups?: Record<string, GroupRules>;
  /** The properties its view shows, in order (`properties`); TOML blocks only. */
  properties?: string[];
  /** The table's other columns (`tableColumns`), the title always shown; TOML blocks only. */
  tableColumns?: TableColumn[];
  /** How its table shows on a phone (`tableNarrow`); TOML blocks only. */
  tableNarrow?: TableNarrow;
  /** The rules highlighting a value (`highlight`); none takes its view's away. */
  highlight?: HighlightRule[];
  /** The totals it shows (`totals`), each `Name = formula` (formulas/domain/formula.ts); TOML blocks only. */
  totals?: string[];
  /** The values computed for each note (`formulas`), each `name = expression`; TOML blocks only. */
  formulas?: string[];
  /** The IANA zone its relative dates (`today`, `this-month`) are read in, for every reader. */
  tz?: string;
};

const parts = (text: string | undefined) =>
  (text ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

/** The `<group>=<n>` parts of a value, each a group (as a tag, without #) and a count above 0. */
const groupCounts = (text: string | undefined) =>
  parts(text).flatMap((part): [string, number][] => {
    const m = /^#?([^=]+?)\s*=\s*(\d+)$/.exec(part);
    const n = Number(m?.[2]);
    return m && n > 0 ? [[m[1]!.toLowerCase(), n]] : [];
  });

/** `limit:`'s and `latest:`'s counts by group, or nothing when neither names one. */
function readGroups(limits: string | undefined, latest: string | undefined) {
  const groups = new Map<string, GroupRules>();
  for (const [group, limit] of groupCounts(limits))
    groups.set(group, { ...groups.get(group), limit });
  for (const [group, n] of groupCounts(latest))
    groups.set(group, { ...groups.get(group), latest: n });
  return groups.size ? Object.fromEntries(groups) : undefined;
}

/** `sort: <column> [desc]`, or nothing for a column no table has. */
function readSort(text: string | undefined): Embed["sort"] {
  const [by, order] = (text ?? "").toLowerCase().split(/\s+/);
  if (!isTableColumn(by)) return undefined;
  // `desc` always said: merged over a view sorted backwards, an ascending sort: must say so.
  return { by, desc: order === "desc" };
}

/**
 * The block's version, from what follows `pad-view` on its fence (`v2`); 1 when nothing does,
 * and NaN for anything else, which no reader knows.
 */
export const embedVersion = (meta: string | undefined) => {
  const v = meta?.trim();
  if (!v) return 1;
  const m = /^v(\d+)$/.exec(v);
  return m ? Number(m[1]) : Number.NaN;
};

/** What a `pad-view` block of a version this code reads asks for; null when it can't be shown. */
export function readEmbed(code: string, meta?: string): Embed | null {
  if (embedVersion(meta) > EMBED_VERSION || Number.isNaN(embedVersion(meta))) return null;
  const fields = new Map<string, string>();
  for (const line of code.split("\n")) {
    const m = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/i.exec(line);
    if (m) fields.set(m[1]!.toLowerCase(), m[2]!);
  }
  const query = fields.get("query") || undefined;
  const view = fields.get("view") || undefined;
  if (!query && !view) return null;
  // The block's own count is the part of `limit:` with no group: `limit: 20, doing=2`.
  const limit = Number(parts(fields.get("limit")).find((part) => /^\d+$/.test(part)));
  const layout = fields.get("layout");
  const group = fields.get("group")?.toLowerCase();
  const none = fields.get("none")?.toLowerCase();
  const sort = readSort(fields.get("sort"));
  const rows = fields.get("rows")?.toLowerCase();
  const groups = readGroups(fields.get("limit"), fields.get("latest"));
  const columns = parts(fields.get("columns"))
    .map((c) => c.replace(/^#/, "").toLowerCase())
    .filter(Boolean);
  return {
    ...(query && { query }),
    ...(view && { view }),
    ...(layout && { layout }),
    limit:
      Number.isInteger(limit) && limit > 0
        ? Math.min(limit, EMBED_LIMITS.most)
        : EMBED_LIMITS.default,
    ...(group && { group }),
    ...(columns.length && { columns }),
    ...((none === "hide" || none === "show") && { none }),
    ...(sort && { sort }),
    ...((rows === "space" || rows === "none") && { rows }),
    ...(groups && { groups }),
  };
}

/**
 * The layout options (shared/domain/domain.ts LAYOUT_OPTIONS) a block sets itself, as a patch over its
 * view's (views/domain/layouts.ts mergeViewOptions), so a block reads its view as every client does.
 * `group:` and `columns:` are the board's `groupBy`: a prefix without a separator gets one
 * (`status` groups by the `status:` tags); `tags` needs its columns. `none:` is its `hideNone`,
 * part of the block's grouping, or else a change to the view's (no `by`, so it merges). `sort:`
 * is the table's order. `rows:` is `rowsBy` (`none` removes the view's), and a group's `limit=` and
 * `latest=` its `groups`, merged over the view's group by group. `properties`, `highlight` and
 * `tableColumns` are the view's own options of those names. Nothing it can show is no option.
 */
export function embedOptions({
  group,
  columns,
  none,
  sort,
  rows,
  groups,
  properties,
  highlight,
  tableColumns,
  tableNarrow,
  totals,
  formulas,
}: Pick<
  Embed,
  | "group"
  | "columns"
  | "none"
  | "sort"
  | "rows"
  | "groups"
  | "properties"
  | "highlight"
  | "tableColumns"
  | "tableNarrow"
  | "totals"
  | "formulas"
>): Record<string, unknown> {
  const groupBy =
    groupOf(group, columns, none === "hide") ?? (none && { hideNone: none === "hide" || null });
  return {
    ...(groupBy && { groupBy }),
    ...(sort && { sort }),
    ...(rows && { rowsBy: rows === "space" ? rows : null }),
    ...(groups && { groups }),
    ...(properties && { properties }),
    ...(highlight && { highlight }),
    ...(tableColumns && { tableColumns }),
    ...(tableNarrow && { tableNarrow }),
    ...(totals && { totals }),
    ...(formulas && { formulas }),
  };
}

/** The block's own grouping, if `group:` names one it can show; a checklist has no leftovers. */
function groupOf(group: string | undefined, columns: string[] | undefined, hide: boolean) {
  if (!group) return undefined;
  if (group === "checklist") return { by: "checklist" } as const;
  const month = /^month\(([^()\s]+)\)$/.exec(group);
  if (month) return { by: "month", property: month[1]!, ...(hide && { hideNone: true }) } as const;
  const hidden = hide && { hideNone: true };
  if (group === "tags")
    return columns?.length ? { by: "tags", tags: columns, ...hidden } : undefined;
  const prefix = /[:/=-]$/.test(group) ? group : `${group}:`;
  return { by: "prefix", prefix, ...(columns?.length && { columns }), ...hidden };
}

/**
 * One string per thing an embed asks for, so what the server found for a block can be matched
 * to the block as the renderer reads it (a shared note's embeds). Two blocks asking for the same
 * show the same notes, so they may share a key.
 */
export const embedKey = (
  embed: Pick<Embed, "query" | "view" | "limit" | "totals" | "tz" | "group" | "sort" | "formulas">,
) =>
  JSON.stringify([
    embed.view ?? null,
    embed.query ?? null,
    embed.limit,
    // Only a block that asks for them, so the keys of every older block stay as they were. The
    // grouping is part of it because a block's totals follow it (one answer for each group).
    ...(embed.totals || embed.tz || embed.group
      ? [embed.totals ?? null, embed.tz ?? null, embed.group ?? null]
      : []),
    // Its order is over every note it finds, so a block with another one shows other notes.
    ...(embed.sort ? [embed.sort.by, embed.sort.desc] : []),
    // What a block computes is part of what it shows: another formula, other values.
    ...(embed.formulas ? [embed.formulas] : []),
  ]);
