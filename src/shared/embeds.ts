// A view embedded in a note: a fenced block whose info string is `pad-view`, holding `key: value`
// lines. Pad's markdown extension (shared/markdown.ts): anywhere it isn't understood it is a code
// block, so it reads as the text it is.
//
//   ```pad-view
//   query: #todo kind:note
//   layout: board
//   group: status:
//   columns: todo, doing, later, done
//   none: hide
//   sort: updated desc
//   limit: 10
//   ```
//
// Versioned on the fence (`pad-view` is version 1, `pad-view v2` the next): a reader shows a
// version it doesn't know as text. Keys it doesn't know are left out, so a version only grows:
// `group:` and `columns:` came later to version 1 (dialect v4, shared/markdown.ts), `none:` and
// `sort:` later still (v5), and a reader without them shows what its view keeps.
//
// A block sets every view option a view can (docs/clients.md, View options); test/clients.test.ts
// fails when a new option has no key here.

import { TABLE_COLUMNS, type TableColumn } from "./layouts";

export const EMBED_LANG = "pad-view";

/** The newest version of the block this code reads. */
export const EMBED_VERSION = 1;

/** The most notes an embedded view shows, and how many when it doesn't say. */
export const EMBED_LIMITS = { most: 50, default: 10 } as const;

export type Embed = {
  /** A search, operators included (shared/query.ts), or… */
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
  /** A table's order: a column, and `desc` after it to run backwards. */
  sort?: { by: TableColumn; desc?: true };
};

const isColumn = (v: string | undefined): v is TableColumn =>
  (TABLE_COLUMNS as readonly (string | undefined)[]).includes(v);

/** `sort: <column> [desc]`, or nothing for a column no table has. */
function readSort(text: string | undefined): Embed["sort"] {
  const [by, order] = (text ?? "").toLowerCase().split(/\s+/);
  if (!isColumn(by)) return undefined;
  return order === "desc" ? { by, desc: true } : { by };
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
  const limit = Number(fields.get("limit"));
  const layout = fields.get("layout");
  const group = fields.get("group")?.toLowerCase();
  const none = fields.get("none")?.toLowerCase();
  const sort = readSort(fields.get("sort"));
  const columns = (fields.get("columns") ?? "")
    .split(",")
    .map((c) => c.trim().replace(/^#/, "").toLowerCase())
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
  };
}

/**
 * The layout options (shared/domain.ts LAYOUT_OPTIONS) a block sets itself, as a patch over its
 * view's (shared/layouts.ts mergeViewOptions), so a block reads its view as every client does.
 * `group:` and `columns:` are the board's `groupBy`: a prefix without a separator gets one
 * (`status` groups by the `status:` tags); `tags` needs its columns. `none:` is its `hideNone`,
 * part of the block's grouping, or else a change to the view's (no `by`, so it merges). `sort:`
 * is the table's order. Nothing it can show is no option.
 */
export function embedOptions({
  group,
  columns,
  none,
  sort,
}: Pick<Embed, "group" | "columns" | "none" | "sort">): Record<string, unknown> {
  const grouping = groupOf(group, columns);
  const hidden = none === "hide" ? { hideNone: true } : {};
  const groupBy =
    grouping?.by === "checklist"
      ? grouping
      : grouping
        ? { ...grouping, ...hidden }
        : none
          ? { hideNone: none === "hide" ? true : null }
          : undefined;
  // `desc` always sent: merged over a view sorted backwards, an ascending `sort:` would keep its desc.
  return { ...(groupBy && { groupBy }), ...(sort && { sort: { by: sort.by, desc: !!sort.desc } }) };
}

function groupOf(group: string | undefined, columns: string[] | undefined) {
  if (!group) return undefined;
  if (group === "checklist") return { by: "checklist" } as const;
  if (group === "tags") return columns?.length ? { by: "tags", tags: columns } : undefined;
  const prefix = /[:/=-]$/.test(group) ? group : `${group}:`;
  return { by: "prefix", prefix, ...(columns?.length && { columns }) };
}

/**
 * One string per thing an embed asks for, so what the server found for a block can be matched
 * to the block as the renderer reads it (a shared note's embeds). Two blocks asking for the same
 * show the same notes, so they may share a key.
 */
export const embedKey = (embed: Pick<Embed, "query" | "view" | "limit">) =>
  JSON.stringify([embed.view ?? null, embed.query ?? null, embed.limit]);
