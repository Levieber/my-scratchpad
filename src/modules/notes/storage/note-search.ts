// The search every list, count, total and export reads notes with.
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";
import type { Fragment } from "effect/sql/Statement";

import {
  authorNames,
  type Origin,
  ORIGIN_FILTERS,
  ORIGIN_PARTS,
  type OriginQuery,
} from "@/modules/access/domain/author";
import { roleTag } from "@/modules/access/domain/roles";
import { noteProgress } from "@/modules/notes/domain/checklist";
import {
  matcherOf,
  parseCondition,
  type PropertySort,
  sortKeyOf,
} from "@/modules/properties/domain/properties";
import { LIST_LIMIT, LIST_MOST } from "@/modules/search/domain/search-filters";
import { columnOf, orderNotes } from "@/modules/views/domain/sorting";
import type { Note } from "@/shared/domain/domain";
import { nowIso, run } from "@/shared/storage/sql";

import type { makeNoteLinks } from "./note-links";
import { ALIVE, decodeNote, NOTE_COLUMNS, SPACE_OF } from "./rows";

export type ListQuery = OriginQuery & {
  /** Full-text search words; the search operators are parsed before this (search/domain/query.ts). */
  q?: string | undefined;
  /** `human`, `agent` (anyone else), or an author's name. */
  author?: string | undefined;
  /** Notes must carry every one of these. */
  tags?: readonly string[] | undefined;
  /**
   * Notes must carry one tag of each group; a pattern ending in `*` is a prefix (`status:*`), and
   * one may be a property condition (properties/domain/properties.ts).
   */
  anyTags?: readonly (readonly string[])[] | undefined;
  /** Tags (or prefixes, as in anyTags) the notes must not carry. */
  notTags?: readonly string[] | undefined;
  /** As author, each one excluded. */
  notAuthors?: readonly string[] | undefined;
  /** Only the notes under this page at any depth: an id, or a title as a link reads it. */
  under?: string | undefined;
  /** Only the notes under this page; `none` for those at the top. */
  parent?: string | undefined;
  /** Only the pages: notes with a note under them, as their `subpages` counts it. */
  pages?: boolean | undefined;
  /** Only the notes in this Space (a note's `space_id`); `none` for those in none. */
  space?: string | undefined;
  /** The day relative conditions count from, `YYYY-MM-DD`; UTC's today without one. */
  today?: string | undefined;
  /** By a property; the latest updated first without one, and among equal values. */
  sort?: PropertySort | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
  /** The notes in the trash too, as an export that includes them reads them. */
  trash?: boolean | undefined;
  /** Only notes that have a share link (for components on a shared page). */
  shared?: boolean | undefined;
  /** Leave out the notes under a `kind:records` page, at any depth (notes/domain/records.ts). */
  hideRecords?: boolean | undefined;
};

export const makeNoteSearch = (
  sql: SqlClient.SqlClient,
  userId: string,
  resolveLinks: ReturnType<typeof makeNoteLinks>["resolveLinks"],
) => {
  const mine = sql`owner_id = ${userId}`;

  // Tags are stored lowercased.
  const tagIs = (tag: string) =>
    sql`EXISTS (SELECT 1 FROM json_each(n.tags) WHERE value = ${tag.toLowerCase()})`;
  // A pattern ending in `*` is a prefix: `status:*` is any status.
  const hasTag = (pattern: string) =>
    pattern.endsWith("*")
      ? sql`EXISTS (SELECT 1 FROM json_each(n.tags)
              WHERE instr(value, ${pattern.slice(0, -1).toLowerCase()}) = 1)`
      : tagIs(pattern);

  const authorIs = (author: string) =>
    author.toLowerCase() === "agent"
      ? sql`n.author <> 'human'`
      : sql`lower(n.author) IN ${sql.in(authorNames(author))}`;
  // `IS`, which is never null: excluding a client keeps the notes that name none.
  const originIs = (part: keyof Origin, value: string) =>
    sql`${sql.literal(`lower(n.${part})`)} IS ${value.toLowerCase()}`;

  // The page is read as a link reads its target, so `in:` and `[[...]]` never disagree; a title
  // that names no note finds nothing.
  const pageOf = (under: string) =>
    Effect.gen(function* () {
      // An id is asked for directly; only a title needs the scan a link's target does.
      const byId = yield* run(
        sql`SELECT 1 FROM notes WHERE ${mine} AND id = ${under} AND deleted_at IS NULL`,
      );
      return byId.length ? under : (yield* resolveLinks([under])).get(under);
    });

  /**
   * For each property condition among `patterns`, the stored tags that meet it. Values are read
   * by the one code in properties/domain/properties.ts, and SQL only looks the tags up.
   */
  const meeting = (patterns: readonly string[], today: string | undefined) =>
    Effect.gen(function* () {
      const met = new Map<string, string>();
      const conditions = [...new Set(patterns)].flatMap((pattern) => {
        const condition = parseCondition(pattern);
        return condition ? [{ pattern, condition }] : [];
      });
      if (!conditions.length) return met;
      // Only a relative condition reads the day, and its caller says which; see readListQuery.
      const day = today ?? (yield* nowIso).slice(0, 10);
      // One scan of the tags per property, however many conditions name it.
      const stored = new Map<string, readonly string[]>();
      for (const { pattern, condition } of conditions) {
        let tags = stored.get(condition.name);
        if (!tags) {
          const rows = yield* run(sql<{ tag: string }>`
            SELECT DISTINCT t.value AS tag FROM notes n, json_each(n.tags) t
            WHERE n.owner_id = ${userId} AND instr(t.value, ${`${condition.name}:`}) = 1`);
          tags = rows.map((r) => r.tag);
          stored.set(condition.name, tags);
        }
        met.set(pattern, JSON.stringify(tags.filter(matcherOf(condition, day))));
      }
      return met;
    });

  /** The notes a search finds, as `filterOf` reads them, or none when `in:` names no page. */
  const searching = <A>(
    query: ListQuery,
    read: (from: Fragment, filter: Fragment) => Effect.Effect<A>,
    none: A,
  ): Effect.Effect<A> =>
    Effect.gen(function* () {
      const page = query.under === undefined ? undefined : yield* pageOf(query.under);
      if (query.under !== undefined && !page) return none;
      const patterns = [...(query.anyTags ?? []).flat(), ...(query.notTags ?? [])];
      const met = yield* meeting(patterns, query.today);
      return yield* read(...filterOf(query, met, page));
    });

  const latestFirst = sql.literal("ORDER BY n.updated_at DESC, n.rowid DESC");

  /**
   * What a sort reads of every match, in `inOrder`. Bodies are read for a progress sort alone,
   * since only it needs them.
   */
  const sortableMatches = (
    from: Fragment,
    filter: Fragment,
    by: PropertySort | null,
    inOrder: Fragment,
  ) =>
    Effect.gen(function* () {
      const body = by?.by === "progress" && !by.abs ? sql.literal("n.body") : sql.literal("''");
      const matches = yield* sql<{
        id: string;
        title: string;
        author: string;
        updated_at: string;
        tags: string;
        body: string;
      }>`SELECT n.id, n.title, n.author, n.updated_at, n.tags, ${body} AS body
        FROM ${from} ${filter} ${inOrder}`;
      return matches.map((m) => {
        const tags = JSON.parse(m.tags) as string[];
        return {
          id: m.id,
          title: m.title,
          author: m.author,
          updated_at: m.updated_at,
          tags,
          progress: noteProgress({ tags, body: m.body }),
        };
      });
    });

  /** The notes of `ids`, whole, in that order. */
  const inIdOrder = (ids: readonly string[]) =>
    // `key` is each id's place in the array.
    sql`SELECT ${sql.literal(NOTE_COLUMNS)}
      FROM json_each(${JSON.stringify(ids)}) p JOIN notes n ON n.id = p.value
      WHERE n.owner_id = ${userId} ORDER BY p.key`;

  /**
   * A page of the matches in the order of a sort (a column or a property): what the sort reads of
   * every match is read and ordered here (views/domain/sorting.ts), then only the page's notes whole.
   */
  const pageBySort = (
    from: Fragment,
    filter: Fragment,
    by: PropertySort,
    [start, end]: [number, number],
  ) =>
    Effect.gen(function* () {
      const matches = yield* sortableMatches(from, filter, by, latestFirst);
      const ids = orderNotes(matches, by)
        .slice(start, end)
        .map((m) => m.id);
      return yield* inIdOrder(ids);
    });

  const list = ({ limit = LIST_LIMIT, offset = 0, sort, ...query }: ListQuery = {}): Effect.Effect<
    Note[]
  > => {
    const size = Math.min(limit, LIST_MOST);
    return searching(
      query,
      (from, filter) =>
        run(
          Effect.flatMap(
            sort
              ? pageBySort(from, filter, sort, [offset, offset + size])
              : sql`SELECT ${sql.literal(NOTE_COLUMNS)} FROM ${from} ${filter} ${latestFirst}
                    LIMIT ${size} OFFSET ${offset}`,
            (rows) => Effect.forEach(rows, decodeNote),
          ),
        ),
      [],
    );
  };

  /** How many notes a search finds, every page of them. */
  const count = (query: ListQuery = {}): Effect.Effect<number> =>
    searching(
      query,
      (from, filter) =>
        Effect.map(
          run(sql<{ count: number }>`SELECT COUNT(*) AS count FROM ${from} ${filter}`),
          ([row]) => row?.count ?? 0,
        ),
      0,
    );

  /**
   * The tags of every note a search finds, not a page of them: what totals are made from. Lean on
   * purpose (no bodies), and plain SQL, so it stays fast at thousands of notes.
   */
  const tagRows = (query: ListQuery = {}): Effect.Effect<{ id: string; tags: string[] }[]> =>
    searching(
      { ...query, limit: undefined, offset: undefined },
      (from, filter) =>
        Effect.map(
          run(sql<{ id: string; tags: string }>`SELECT n.id, n.tags FROM ${from} ${filter}`),
          (rows) => rows.map((r) => ({ id: r.id, tags: JSON.parse(r.tags) as string[] })),
        ),
      [],
    );

  /**
   * Every match as lean rows, first to last by `sort` ascending (ties by when they were made), for
   * a figure that accumulates. `placed` is false for a note the sort's property can't place; with
   * no `sort` the rows are in the order they were made.
   */
  const orderedRows = ({ sort, ...query }: ListQuery = {}): Effect.Effect<
    { id: string; tags: string[]; placed: boolean }[]
  > =>
    searching(
      { ...query, limit: undefined, offset: undefined },
      (from, filter) =>
        Effect.map(
          run(
            sortableMatches(from, filter, sort ?? null, sql.literal("ORDER BY n.created_at, n.id")),
          ),
          (matches) =>
            (sort ? orderNotes(matches, { ...sort, desc: false }) : matches).map((m) => ({
              id: m.id,
              tags: m.tags,
              placed: !sort || columnOf(sort) !== null || sortKeyOf(m.tags, sort) !== undefined,
            })),
        ),
      [],
    );

  /** The notes of `ids` that are there, whole, in that order. */
  const getMany = (ids: readonly string[]): Effect.Effect<Note[]> =>
    run(Effect.flatMap(inIdOrder(ids), (rows) => Effect.forEach(rows, decodeNote)));

  const filterOf = (
    {
      q,
      author,
      tags = [],
      anyTags = [],
      notTags = [],
      notAuthors = [],
      parent,
      pages = false,
      space,
      trash = false,
      shared = false,
      hideRecords = false,
      ...origin
    }: ListQuery,
    met: ReadonlyMap<string, string>,
    page?: string,
  ): [from: Fragment, filter: Fragment] => {
    const where = [sql`n.owner_id = ${userId}`, ...(trash ? [] : [sql.literal(ALIVE)])];
    let from = sql.literal("notes n");
    if (q?.trim()) {
      from = sql.literal("notes n JOIN notes_fts f ON f.rowid = n.rowid");
      // Quote each term so user input can't break FTS syntax; prefix-match the last one.
      const terms = q
        .trim()
        .split(/\s+/)
        .map((t) => `"${t.replace(/"/g, '""')}"`);
      terms[terms.length - 1] += "*";
      where.push(sql`notes_fts MATCH ${terms.join(" ")}`);
    }
    if (author) where.push(authorIs(author));
    for (const a of notAuthors) where.push(sql`NOT (${authorIs(a)})`);
    for (const part of ORIGIN_PARTS) {
      if (origin[part]) where.push(originIs(part, origin[part]));
      for (const value of origin[ORIGIN_FILTERS[part]] ?? [])
        where.push(sql`NOT (${originIs(part, value)})`);
    }
    for (const tag of tags) where.push(tagIs(tag));
    // A property condition is met by one of the tags `meeting` found for it.
    const carries = (pattern: string) => {
      const found = met.get(pattern);
      return found === undefined
        ? hasTag(pattern)
        : sql`EXISTS (SELECT 1 FROM json_each(n.tags)
                WHERE value IN (SELECT value FROM json_each(${found})))`;
    };
    for (const group of anyTags) where.push(sql.or(group.map(carries)));
    for (const tag of notTags) where.push(sql`NOT ${carries(tag)}`);
    // Down from the page, not through one in the trash (NOTE_COLUMNS reads its children as at
    // the top, so they are no longer under the page), unless the trash is asked for too.
    const alive = trash ? sql.literal("") : sql.literal("AND deleted_at IS NULL");
    if (page)
      where.push(sql`n.id IN (
        WITH RECURSIVE under(id) AS (
          SELECT id FROM notes WHERE ${mine} AND parent_id = ${page} ${alive}
          UNION SELECT c.id FROM notes c JOIN under u ON c.parent_id = u.id
          WHERE c.owner_id = ${userId} ${alive}
        )
        SELECT id FROM under)`);
    // At the top: no page, or a page in the trash (NOTE_COLUMNS reads its parent as none).
    if (parent)
      where.push(
        parent === "none"
          ? sql`(n.parent_id IS NULL OR NOT EXISTS (
                  SELECT 1 FROM notes p WHERE p.id = n.parent_id AND p.owner_id = ${userId} AND p.deleted_at IS NULL))`
          : // Looked up, so a page a limited credential can't see isn't confirmed by what is under it.
            sql`n.parent_id = (SELECT p.id FROM notes p WHERE p.id = ${parent} AND p.owner_id = ${userId})`,
      );
    if (pages)
      where.push(
        sql`EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.owner_id = ${userId} AND c.deleted_at IS NULL)`,
      );
    if (shared) where.push(sql`EXISTS (SELECT 1 FROM shares s WHERE s.note_id = n.id)`);
    // One walk down from every live record page, not a lookup up from each note, so a list stays
    // fast with thousands of entries. A record page in the trash holds nothing back: what was
    // under it reads as at the top.
    if (hideRecords)
      where.push(sql`n.id NOT IN (
        WITH RECURSIVE entries(id) AS (
          SELECT c.id FROM notes r JOIN notes c ON c.parent_id = r.id
          WHERE r.owner_id = ${userId} AND c.owner_id = ${userId}
            AND r.deleted_at IS NULL AND c.deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM json_each(r.tags) WHERE value = ${roleTag("records")})
          UNION SELECT c.id FROM notes c JOIN entries e ON c.parent_id = e.id
          WHERE c.owner_id = ${userId} AND c.deleted_at IS NULL
        )
        SELECT id FROM entries)`);
    if (space)
      where.push(
        space === "none"
          ? sql`${sql.literal(SPACE_OF)} IS NULL`
          : sql`${sql.literal(SPACE_OF)} = ${space}`,
      );
    return [from, where.length ? sql`WHERE ${sql.and(where)}` : sql.literal("")];
  };

  return { list, count, tagRows, orderedRows, getMany };
};
