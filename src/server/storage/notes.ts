// Notes: create, read, change, delete and search.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import type { Fragment } from "effect/sql/Statement";

import {
  authorNames,
  type Origin,
  ORIGIN_FILTERS,
  ORIGIN_PARTS,
  type OriginQuery,
} from "@/shared/author";
import { noteProgress } from "@/shared/checklist";
import type { LinkedNote, Note, NoteInput, ResolvedLink, Tag } from "@/shared/domain";
import { newId } from "@/shared/ids";
import {
  isValidLinkTarget,
  noteLinks,
  rewriteLinks,
  sameTitle,
  targetsIn,
  titleKey,
} from "@/shared/links";
import {
  matcherOf,
  parseCondition,
  type PropertySort,
  propertiesIn,
  sortKeyOf,
} from "@/shared/properties";
import { kindOf, tagsForKind } from "@/shared/reference";
import { applyEdits, type Edit } from "@/shared/replace";
import { roleTag } from "@/shared/roles";
import { ruled } from "@/shared/rules";
import { columnOf, orderNotes } from "@/shared/sorting";
import { normTags } from "@/shared/tags";
import { deriveTitle } from "@/shared/title";

import type { ActivityLog } from "./activity";
import { EditRefused, InvalidParent, NoteChanged, NoteExists, NoteNotFound } from "./errors";
import { WritingFrom } from "./origin";
import { type makeRevisions, sameContent } from "./revisions";
import { ALIVE, decodeNote, NOTE_COLUMNS, SPACE_OF } from "./rows";
import { nowIso, run } from "./sql";

export type ListQuery = OriginQuery & {
  /** Full-text search words; the search operators are parsed before this (shared/query.ts). */
  q?: string | undefined;
  /** `human`, `agent` (anyone else), or an author's name. */
  author?: string | undefined;
  /** Notes must carry every one of these. */
  tags?: readonly string[] | undefined;
  /**
   * Notes must carry one tag of each group; a pattern ending in `*` is a prefix (`status:*`), and
   * one may be a property condition (shared/properties.ts).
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
  /** Leave out the notes under a `kind:records` page, at any depth (shared/records.ts). */
  hideRecords?: boolean | undefined;
};

/** `tags` with what an older client's `kind` asks for (shared/reference.ts); as they are without. */
const requestedTags = (tags: string[], { kind }: NoteInput) =>
  kind === undefined ? tags : tagsForKind(tags, kind);

const invalidParent = (rule: NonNullable<InvalidParent["rule"]>, ...params: string[]) => {
  const { message: reason } = ruled(rule, ...params);
  return new InvalidParent({ reason, rule, ...(params.length > 0 && { params }) });
};

export const makeNotes = (
  sql: SqlClient.SqlClient,
  userId: string,
  record: ReturnType<typeof makeRevisions>["record"],
  activity: ActivityLog,
) => {
  const mine = sql`owner_id = ${userId}`;

  // A note in the trash is not found: only restoring it, or deleting it for good, reaches it.
  const findNote = (id: string) =>
    Effect.flatMap(
      sql`SELECT ${sql.literal(NOTE_COLUMNS)} FROM notes n
          WHERE n.owner_id = ${userId} AND n.id = ${id} AND ${sql.literal(ALIVE)}`,
      (rows) =>
        rows[0] ? Effect.map(decodeNote(rows[0]), Option.some) : Effect.succeed(Option.none()),
    );

  const getNote = (id: string) =>
    Effect.flatMap(findNote(id), (found) =>
      Option.isSome(found) ? Effect.succeed(found.value) : Effect.fail(new NoteNotFound({ id })),
    );

  /**
   * Fails with InvalidParent unless `parent` exists and is neither `id` nor a page under it,
   * which would make a loop no tree could show. A page in the trash doesn't exist, but for an
   * import (`trash`), which puts back what was under a page it also puts back in the trash.
   */
  const checkParent = (id: string, parent: string, { trash = false } = {}) =>
    Effect.gen(function* () {
      if (parent === id) yield* invalidParent("parentSelf");
      else {
        const alive = trash ? sql.literal("") : sql.literal("AND deleted_at IS NULL");
        if (!(yield* sql`SELECT 1 FROM notes WHERE ${mine} AND id = ${parent} ${alive}`).length)
          yield* invalidParent("parentMissing", parent);
        else {
          const above = yield* sql`
            WITH RECURSIVE up(id) AS (
              SELECT parent_id FROM notes WHERE ${mine} AND id = ${parent}
              UNION SELECT n.parent_id FROM notes n JOIN up ON n.id = up.id WHERE n.owner_id = ${userId}
            )
            SELECT 1 FROM up WHERE id = ${id} LIMIT 1`;
          if (above.length) yield* invalidParent("parentLoop");
        }
      }
    });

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
   * by the one code in shared/properties.ts, and SQL only looks the tags up.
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
   * every match is read and ordered here (shared/sorting.ts), then only the page's notes whole.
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

  const list = ({ limit = 50, offset = 0, sort, ...query }: ListQuery = {}): Effect.Effect<
    Note[]
  > => {
    const size = Math.min(limit, 500);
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
          : sql`n.parent_id = ${parent}`,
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

  const create = (input: NoteInput, author = "human") =>
    run(
      Effect.gen(function* () {
        const now = yield* nowIso;
        const body = input.body ?? "";
        const tags = requestedTags(normTags(input.tags), input);
        const note: Note = {
          id: input.id ?? newId(),
          title: input.title?.trim() || deriveTitle(body),
          body,
          tags,
          author,
          ...(yield* WritingFrom),
          created_at: now,
          updated_at: now,
          progress: noteProgress({ tags, body }),
          parent_id: input.parent_id ?? null,
          subpages: 0,
          space_id: null,
        };
        // A client retrying a create whose response it never got learns it already succeeded. An
        // id in the trash is taken too: restoring that note must not collide.
        if ((yield* sql`SELECT 1 FROM notes WHERE id = ${note.id}`).length)
          return yield* new NoteExists({ id: note.id });
        if (note.parent_id) yield* checkParent(note.id, note.parent_id);
        const { progress: _, subpages: __, space_id: ___, ...row } = note;
        yield* sql`INSERT INTO notes ${sql.insert({
          ...row,
          owner_id: userId,
          tags: JSON.stringify(note.tags),
          kind: kindOf(note.tags),
        })}`;
        const rev = yield* record(note, author);
        yield* activity.append({
          created_at: note.created_at,
          author,
          action: "note.create",
          target: note.id,
          detail: { revision_id: rev.id },
        });
        // Read back: its Space comes from the pages above it.
        return yield* getNote(note.id);
      }).pipe(sql.withTransaction),
    );

  const update = (
    id: string,
    patch: NoteInput,
    author = "human",
    /** Checked inside the write's transaction, so no other write can slip past it. */
    ifMatch: (current: Note) => boolean = () => true,
    /** `fold: false`: a revision of its own, however soon after its author's last. */
    { fold = true }: { fold?: boolean } = {},
  ) =>
    run(
      Effect.gen(function* () {
        const cur = yield* getNote(id);
        if (!ifMatch(cur)) return yield* new NoteChanged({ id });
        if (patch.parent_id) yield* checkParent(id, patch.parent_id);
        const body = patch.body ?? cur.body;
        const fields = {
          title: patch.title !== undefined ? patch.title.trim() || deriveTitle(body) : cur.title,
          body,
          tags: requestedTags(patch.tags !== undefined ? normTags(patch.tags) : cur.tags, patch),
        };
        const parent_id = patch.parent_id !== undefined ? patch.parent_id : cur.parent_id;
        const contentChanged = !sameContent(cur, fields);
        // As stored: `cur` reads a note under a page in the trash as at the top, and moving it to
        // the top is still a move, or restoring that page would take it back.
        const [stored] = yield* sql<{ parent_id: string | null }>`
          SELECT parent_id FROM notes WHERE ${mine} AND id = ${id}`;
        const wasUnder = stored!.parent_id;
        const parentChanged = patch.parent_id !== undefined && parent_id !== wasUnder;
        // A no-op keeps the version, so it doesn't refuse another client's If-Match for nothing.
        if (!contentChanged && !parentChanged) return cur;
        const now = yield* Clock.currentTimeMillis;
        const next: Note = {
          ...cur,
          ...fields,
          // Always later than the last write, even within one millisecond: updated_at is the
          // version clients send back in If-Match, so two writes must never share one.
          updated_at: new Date(Math.max(now, Date.parse(cur.updated_at) + 1)).toISOString(),
          progress: noteProgress(fields),
          parent_id,
        };
        // The parent only when asked: under a page in the trash, `cur` reads none, and writing
        // that back would keep the note from going back under the page when it is restored.
        yield* sql`UPDATE notes SET ${sql.update({
          title: next.title,
          body: next.body,
          tags: JSON.stringify(next.tags),
          kind: kindOf(next.tags),
          ...(patch.parent_id !== undefined && { parent_id: next.parent_id }),
          updated_at: next.updated_at,
        })} WHERE ${mine} AND id = ${id}`;
        const previousParent = parentChanged ? wasUnder : undefined;
        if (contentChanged) {
          const rev = yield* record(next, author, { fold });
          if (rev.kind === "created")
            yield* activity.append({
              created_at: next.updated_at,
              author,
              action: "note.edit",
              target: id,
              detail: {
                revision_id: rev.id,
                ...(previousParent !== undefined && { previous_parent_id: previousParent }),
              },
            });
          else if (rev.kind === "folded")
            yield* activity.foldRevision(id, rev.id, next.updated_at, author, previousParent);
          else yield* activity.dropRevision(id, rev.id, next.updated_at, author, previousParent);
        } else {
          yield* activity.append({
            created_at: next.updated_at,
            author,
            action: "note.edit",
            target: id,
            detail: { previous_parent_id: wasUnder },
          });
        }
        // Read back: a new page or a `space` tag changes its Space.
        return yield* getNote(id);
      }).pipe(sql.withTransaction),
    );

  // One transaction around the read and the write: another request's write can't land between them.
  const append = (
    id: string,
    text: string,
    author = "human",
    ifMatch: (current: Note) => boolean = () => true,
  ) =>
    run(
      Effect.gen(function* () {
        const cur = yield* getNote(id);
        const sep = text && cur.body && !cur.body.endsWith("\n") ? "\n" : "";
        return yield* update(id, { body: cur.body + sep + text }, author, ifMatch);
      }).pipe(sql.withTransaction),
    );

  /**
   * `edits` applied to the note's body, all or none, as one write (one revision, none if the body
   * comes out the same). Read, checked and written in one transaction, like append.
   */
  const replace = (
    id: string,
    edits: readonly Edit[],
    author = "human",
    ifMatch: (current: Note) => boolean = () => true,
  ) =>
    run(
      Effect.gen(function* () {
        const cur = yield* getNote(id);
        if (!ifMatch(cur)) return yield* new NoteChanged({ id });
        const out = applyEdits(cur.body, edits);
        if (!out.ok) {
          const { ok: _, ...refused } = out;
          return yield* new EditRefused(refused);
        }
        return yield* update(id, { body: out.body }, author);
      }).pipe(sql.withTransaction),
    );

  /**
   * The notes linking to `id`, latest first: by its id, or by its title when no note updated
   * later shares it (a title names the latest note with it). Read with the same parser as the
   * PWA's links, from the bodies that hold a link at all, so the two never disagree.
   */
  const backlinks = (id: string) =>
    run(
      Effect.gen(function* () {
        const note = yield* getNote(id);
        // Titles are compared as the PWA does (sameTitle), not by SQLite's NOCASE, which folds
        // ASCII only: "Ção" and "ção" are one title to a link.
        const titles = yield* sql<{ id: string; title: string }>`
          SELECT id, title FROM notes WHERE ${mine} AND deleted_at IS NULL ORDER BY updated_at DESC, rowid DESC`;
        const byTitle = titles.find((t) => sameTitle(t.title, note.title))?.id === id;
        const rows = yield* sql`
          SELECT ${sql.literal(NOTE_COLUMNS)} FROM notes n
          WHERE n.owner_id = ${userId} AND n.id != ${id} AND instr(n.body, '[[') > 0 AND ${sql.literal(ALIVE)}
          ORDER BY n.updated_at DESC, n.rowid DESC`;
        const linking = yield* Effect.forEach(rows, decodeNote);
        return linking.filter((n) =>
          noteLinks(n.body).some(
            ({ target }) => target === id || (byTitle && sameTitle(target, note.title)),
          ),
        );
      }),
    );

  /**
   * The note each `[[target]]` names: an id first, else the latest note with that title, as
   * backlinks and the PWA read a link. Targets that name no note are left out.
   */
  const notesNamed = (targets: readonly string[]) =>
    run(
      Effect.gen(function* () {
        const found = new Map<string, LinkedNote>();
        if (!targets.length) return found;
        const notes = yield* sql<LinkedNote>`
          SELECT id, title FROM notes WHERE ${mine} AND deleted_at IS NULL ORDER BY updated_at DESC, rowid DESC`;
        const byId = new Map(notes.map((n) => [n.id, n]));
        // Latest first, so the first note with a title is the one it names.
        const byTitle = new Map<string, LinkedNote>();
        for (const n of notes)
          if (!byTitle.has(titleKey(n.title))) byTitle.set(titleKey(n.title), n);
        for (const target of targets) {
          const named = byId.get(target) ?? byTitle.get(titleKey(target));
          if (named) found.set(target, named);
        }
        return found;
      }),
    );

  /** The live note whose id `name` is, and those that could be named by it as a title. */
  const pagesNamed = (name: string) =>
    run(
      Effect.map(
        sql<{
          id: string;
          title: string;
        }>`SELECT id, title FROM notes WHERE ${mine} AND deleted_at IS NULL`,
        (notes) => ({
          byId: notes.find((n) => n.id === name) ?? null,
          byTitle: notes.filter((n) => sameTitle(n.title, name)),
        }),
      ),
    );

  /** The id of the note each `[[target]]` names (notesNamed). */
  const resolveLinks = (targets: readonly string[]) =>
    Effect.map(notesNamed(targets), (named) => new Map([...named].map(([t, n]) => [t, n.id])));

  /** The links in a note's body, in order, each with the note it names or null (notesNamed). */
  const links = (id: string) =>
    Effect.gen(function* () {
      const { body } = yield* run(getNote(id));
      const named = yield* notesNamed(targetsIn(body));
      const found = noteLinks(body);
      return found.map((l): ResolvedLink => ({ ...l, note: named.get(l.target) ?? null }));
    });

  /**
   * Live notes whose `[[from]]` / `[[from|text]]` links would be rewritten to `id`'s current title.
   * Empty if any live note still matches `from` by id or title, so a shared title is never redirected.
   */
  const linkRenameCandidates = (id: string, from: string) =>
    Effect.gen(function* () {
      const target = yield* getNote(id);
      const needle = from.trim();
      if (!needle || !isValidLinkTarget(target.title) || sameTitle(needle, target.title))
        return { target, matches: [] as { note: Note; nextBody: string }[] };
      const titles = yield* sql<{ id: string; title: string }>`
        SELECT id, title FROM notes WHERE ${mine} AND deleted_at IS NULL`;
      if (titles.some((t) => t.id === needle || sameTitle(t.title, needle)))
        return { target, matches: [] as { note: Note; nextBody: string }[] };
      const rows = yield* sql`
        SELECT ${sql.literal(NOTE_COLUMNS)} FROM notes n
        WHERE n.owner_id = ${userId} AND n.id != ${id} AND instr(n.body, '[[') > 0 AND ${sql.literal(ALIVE)}
        ORDER BY n.updated_at DESC, n.rowid DESC`;
      const linking = yield* Effect.forEach(rows, decodeNote);
      const matches: { note: Note; nextBody: string }[] = [];
      for (const note of linking) {
        const nextBody = rewriteLinks(note.body, needle, target.title);
        if (nextBody !== note.body) matches.push({ note, nextBody });
      }
      return { target, matches };
    });

  /** The notes `renameLinks(id, from)` would change, without writing anything. */
  const previewRenameLinks = (id: string, from: string) =>
    run(Effect.map(linkRenameCandidates(id, from), ({ matches }) => matches.map((m) => m.note)));

  /**
   * Rewrites every live note's `[[from]]` and `[[from|text]]` to `id`'s current title when no live
   * note still has `from`, recording a distinct revision per changed note by `author`.
   */
  const renameLinks = (
    id: string,
    from: string,
    author = "human",
    ifMatch: (current: Note) => boolean = () => true,
  ) =>
    run(
      Effect.gen(function* () {
        const { target, matches } = yield* linkRenameCandidates(id, from);
        if (!ifMatch(target)) return yield* new NoteChanged({ id });
        const changed: Note[] = [];
        for (const { note, nextBody } of matches) {
          const now = yield* Clock.currentTimeMillis;
          const next: Note = {
            ...note,
            body: nextBody,
            updated_at: new Date(Math.max(now, Date.parse(note.updated_at) + 1)).toISOString(),
            progress: noteProgress({ tags: note.tags, body: nextBody }),
          };
          yield* sql`UPDATE notes SET ${sql.update({
            body: next.body,
            updated_at: next.updated_at,
          })} WHERE ${mine} AND id = ${note.id}`;
          // Always a distinct revision, never folded into an earlier edit: every rewrite shows in
          // history and can be restored independently.
          const rev = yield* record(next, author, { fold: false });
          yield* activity.append({
            created_at: next.updated_at,
            author,
            action: "note.edit",
            target: note.id,
            detail: { revision_id: rev.id },
          });
          changed.push(next);
        }
        return changed;
      }).pipe(sql.withTransaction),
    );

  return {
    list,
    count,
    tagRows,
    orderedRows,
    getMany,
    backlinks,
    links,
    previewRenameLinks,
    renameLinks,
    resolveLinks,
    notesNamed,
    pagesNamed,
    checkParent,
    get: (id: string) => run(getNote(id)),
    create,
    update,
    append,
    replace,

    /**
     * Moves the note to the trash, history, pin and place kept. Its link is revoked, as before:
     * restoring a note never makes it public again behind the person's back.
     */
    delete: (id: string, author = "human", ifMatch: (current: Note) => boolean = () => true) =>
      run(
        Effect.gen(function* () {
          const cur = yield* getNote(id);
          if (!ifMatch(cur)) yield* new NoteChanged({ id });
          else {
            const now = yield* nowIso;
            yield* sql`UPDATE notes SET deleted_at = ${now} WHERE ${mine} AND id = ${id} AND deleted_at IS NULL`;
            yield* sql`DELETE FROM shares WHERE note_id = ${id}`;
            yield* activity.append({ created_at: now, author, action: "note.delete", target: id });
          }
        }).pipe(sql.withTransaction),
      ),

    /** Takes the note out of the trash, as it was. Fails unless it is in the trash. */
    restore: (id: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const rows = yield* sql`UPDATE notes SET deleted_at = NULL
                                  WHERE ${mine} AND id = ${id} AND deleted_at IS NOT NULL RETURNING id`;
          if (!rows.length) return yield* new NoteNotFound({ id });
          yield* activity.append({
            created_at: yield* nowIso,
            author,
            action: "note.restore",
            target: id,
          });
          return yield* getNote(id);
        }).pipe(sql.withTransaction),
      ),

    /**
     * Deletes a note in the trash for good, with its history. Only from the trash: nothing else
     * deletes a note. What was under it stays, at the top.
     */
    purge: (id: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const rows =
            yield* sql`DELETE FROM notes WHERE ${mine} AND id = ${id} AND deleted_at IS NOT NULL RETURNING id`;
          if (!rows.length) yield* new NoteNotFound({ id });
          else
            yield* activity.append({
              created_at: yield* nowIso,
              author,
              action: "note.purge",
              target: id,
            });
        }).pipe(sql.withTransaction),
      ),

    tags: run(
      sql<Tag>`SELECT value AS tag, COUNT(*) AS count FROM notes, json_each(notes.tags)
               WHERE notes.owner_id = ${userId} AND notes.deleted_at IS NULL
               GROUP BY value ORDER BY count DESC, tag`,
    ).pipe(Effect.map((rows) => [...rows])),

    /** The properties the live notes' tags name, read by shared/properties.ts. */
    /** Only the prefixed tags are read, in SQL; grouped per note here for shared/properties.ts. */
    properties: run(
      sql<{ id: string; tag: string }>`SELECT n.id AS id, t.value AS tag
               FROM notes n, json_each(n.tags) t
               WHERE n.owner_id = ${userId} AND n.deleted_at IS NULL AND instr(t.value, ':') > 0`,
    ).pipe(
      Effect.map((rows) => {
        const byNote = new Map<string, string[]>();
        for (const r of rows) byNote.set(r.id, [...(byNote.get(r.id) ?? []), r.tag]);
        return propertiesIn([...byNote.values()].map((tags) => ({ tags })));
      }),
    ),
  };
};
