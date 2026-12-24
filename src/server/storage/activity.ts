// The activity log: every write recorded in SQLite, newest first on read and oldest first on export.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import type {
  ActivityAction,
  ActivityDetail,
  ActivityEntry,
  MovedPage,
  ViewSnapshot,
} from "@/shared/activity";
import { SERVER_AUTHOR } from "@/shared/activity";
import {
  authorNames,
  type Origin,
  ORIGIN_PARTS,
  originOf,
  type OriginQuery,
} from "@/shared/author";
import {
  ActivityDetail as ActivityDetailSchema,
  ActivityEntry as ActivityEntrySchema,
  ViewSnapshot as ViewSnapshotSchema,
} from "@/shared/domain";

import { ActivityNotFound } from "./errors";
import { WritingFrom } from "./origin";
import { nowIso, run } from "./sql";

export type ActivityQuery = Pick<OriginQuery, keyof Origin> & {
  /** `human`, `agent` (anyone else), or an author's name. */
  author?: string | undefined;
  /** ISO date-time; entries at or after this time. */
  since?: string | undefined;
  /** Only entries for this note or view id. */
  target?: string | undefined;
  /** `true` for reviewed entries, `false` for unreviewed. */
  reviewed?: boolean | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
};

export type NewActivity = {
  created_at: string;
  author: string;
  action: ActivityAction;
  target: string;
  detail?: ActivityDetail | null;
  reviewed_at?: string | null;
  /** As an archive recorded it; left out, that of the request being answered. */
  origin?: Origin;
};

const StoredDetail = Schema.NullOr(Schema.fromJsonString(ActivityDetailSchema));
const ActivityRow = Schema.Struct({
  ...ActivityEntrySchema.fields,
  detail: StoredDetail,
});
const decodeActivity = (row: unknown): Effect.Effect<ActivityEntry> =>
  Schema.decodeUnknownEffect(ActivityRow)(row).pipe(Effect.orDie);

/** A change of a note's page, whichever page it was under before (`null` in JSON: the top). */
export const IS_MOVE = `json_type(detail, '$.previous_parent_id') IS NOT NULL`;

// `title` is read from what the entry names, each time: what it is called now, in the trash too.
const ENTRY_COLUMNS = `*, COALESCE(
  (SELECT n.title FROM notes n WHERE n.id = activity.target AND n.owner_id = activity.owner_id),
  (SELECT v.name FROM views v WHERE v.id = activity.target AND v.owner_id = activity.owner_id)) AS title`;

const SnapshotRow = Schema.Struct({
  ...ViewSnapshotSchema.fields,
  options: Schema.fromJsonString(ViewSnapshotSchema.fields.options),
});

const serializeDetail = (detail: ActivityDetail | null | undefined) =>
  detail === null || detail === undefined ? null : JSON.stringify(detail);

export const makeActivity = (
  sql: SqlClient.SqlClient,
  userId: string,
  touch: () => Effect.Effect<void>,
) => {
  const ENTRY = sql.literal(ENTRY_COLUMNS);
  const mine = sql`owner_id = ${userId}`;

  /** Writes `entry` for this user at `at`, as given. */
  const insert = (
    { author, action, target, detail = null, reviewed_at = null, origin }: NewActivity,
    at: string,
  ) =>
    Effect.flatMap(WritingFrom, (from) =>
      sql`INSERT INTO activity ${sql.insert({
        owner_id: userId,
        created_at: at,
        author,
        ...(origin ?? from),
        action,
        target,
        detail: serializeDetail(detail),
        reviewed_at,
      })}`.pipe(Effect.andThen(touch())),
    );

  /**
   * Logs a write being made now, for callers already inside its transaction. Never before this
   * user's latest entry: an edit is logged at its note's version, which a quick run of edits moves
   * a millisecond past the clock each time, and a write after it on the clock's time would then
   * list as made before it. At the same time, the order they were written (`id`) decides.
   */
  const append = (entry: NewActivity) =>
    Effect.gen(function* () {
      const [latest] = yield* sql<{
        at: string | null;
      }>`SELECT MAX(created_at) AS at FROM activity WHERE ${mine}`;
      const at = latest?.at && latest.at > entry.created_at ? latest.at : entry.created_at;
      yield* insert(entry, at);
    });

  const findByRevision = (target: string, revisionId: number) =>
    Effect.flatMap(
      sql`SELECT ${ENTRY} FROM activity
          WHERE ${mine} AND target = ${target} AND json_extract(detail, '$.revision_id') = ${revisionId}
          ORDER BY id DESC LIMIT 1`,
      (rows) => (rows[0] ? decodeActivity(rows[0]) : Effect.succeed(undefined)),
    );

  /**
   * Keeps folded edits (same author and origin within the revision window) as one activity entry,
   * matching `note_revisions`. If the revision predates the activity log, starts an entry for it.
   */
  const foldRevision = Effect.fnUntraced(function* (
    target: string,
    revisionId: number,
    updatedAt: string,
    author: string,
    previousParentId?: string | null,
  ) {
    const existing = yield* findByRevision(target, revisionId);
    if (!existing) {
      yield* append({
        created_at: updatedAt,
        author,
        action: "note.edit",
        target,
        detail: {
          revision_id: revisionId,
          ...(previousParentId !== undefined && { previous_parent_id: previousParentId }),
        },
      });
      return;
    }
    const detail: ActivityDetail = {
      ...existing.detail,
      ...(previousParentId !== undefined &&
        existing.detail?.previous_parent_id === undefined && {
          previous_parent_id: previousParentId,
        }),
    };
    // What it was reviewed as is no longer what it changed.
    yield* sql`UPDATE activity SET ${sql.update({
      created_at: updatedAt,
      detail: serializeDetail(detail),
      reviewed_at: null,
    })} WHERE id = ${existing.id} AND ${mine}`;
    yield* touch();
  });

  /**
   * Drops a folded edit's activity entry when `revisions.record` drops the folded revision (an edit
   * typed and undone within the window), keeping any parent-page move if one happened in that edit.
   */
  const dropRevision = Effect.fnUntraced(function* (
    target: string,
    revisionId: number,
    updatedAt: string,
    author: string,
    previousParentId?: string | null,
  ) {
    const existing = yield* findByRevision(target, revisionId);
    // Null is a page too (the top), so it isn't what is missing.
    const logged = existing?.detail?.previous_parent_id;
    const parent = logged === undefined ? previousParentId : logged;
    if (existing) {
      if (parent !== undefined) {
        yield* sql`UPDATE activity SET ${sql.update({
          created_at: updatedAt,
          detail: serializeDetail({ previous_parent_id: parent }),
          reviewed_at: null,
        })} WHERE id = ${existing.id} AND ${mine}`;
      } else {
        yield* sql`DELETE FROM activity WHERE id = ${existing.id} AND ${mine}`;
      }
      yield* touch();
      return;
    }
    if (previousParentId !== undefined) {
      yield* append({
        created_at: updatedAt,
        author,
        action: "note.edit",
        target,
        detail: { previous_parent_id: previousParentId },
      });
    }
  });

  const filterOf = ({ author, since, target, reviewed, ...origin }: ActivityQuery) => {
    const where = [mine];
    if (author)
      where.push(
        author.toLowerCase() === "agent"
          ? sql`author NOT IN ('human', ${SERVER_AUTHOR})`
          : sql`lower(author) IN ${sql.in(authorNames(author))}`,
      );
    for (const part of ORIGIN_PARTS)
      if (origin[part])
        where.push(sql`${sql.literal(`lower(${part})`)} = ${origin[part].toLowerCase()}`);
    if (since) where.push(sql`created_at >= ${since}`);
    if (target) where.push(sql`target = ${target}`);
    if (reviewed !== undefined)
      where.push(reviewed ? sql`reviewed_at IS NOT NULL` : sql`reviewed_at IS NULL`);
    return where.length ? sql`WHERE ${sql.and(where)}` : sql.literal("");
  };

  const activity = ({ limit = 50, offset = 0, ...query }: ActivityQuery = {}): Effect.Effect<
    ActivityEntry[]
  > =>
    run(
      Effect.flatMap(
        sql`SELECT ${ENTRY} FROM activity ${filterOf(query)}
            ORDER BY created_at DESC, id DESC
            LIMIT ${Math.max(1, Math.min(limit, 500))} OFFSET ${Math.max(0, offset)}`,
        (rows) => Effect.forEach(rows, decodeActivity),
      ),
    );

  /** How many entries a query finds, every page of them. */
  const activityCount = (query: ActivityQuery = {}): Effect.Effect<number> =>
    Effect.map(
      run(sql<{ count: number }>`SELECT COUNT(*) AS count FROM activity ${filterOf(query)}`),
      ([row]) => row?.count ?? 0,
    );

  // One parameter however many ids there are: SQLite counts those.
  const listed = (ids: readonly number[]) =>
    sql`(SELECT value FROM json_each(${JSON.stringify(ids)}))`;

  /** The entries with these ids, newest first; fails when one isn't there. */
  const entriesOf = (ids: readonly number[]) =>
    Effect.gen(function* () {
      const rows = yield* sql`SELECT ${ENTRY} FROM activity WHERE ${mine} AND id IN ${listed(ids)}
                              ORDER BY created_at DESC, id DESC`;
      const entries = yield* Effect.forEach(rows, decodeActivity);
      const found = new Set(entries.map((e) => e.id));
      const missing = ids.find((id) => !found.has(id));
      if (missing !== undefined) return yield* new ActivityNotFound({ id: missing });
      return entries;
    });

  /** Marks entries reviewed; one already marked keeps when it first was. */
  const markReviewed = (ids: readonly number[]) =>
    Effect.flatMap(nowIso, (now) =>
      sql`UPDATE activity SET reviewed_at = ${now}
          WHERE ${mine} AND id IN ${listed(ids)} AND reviewed_at IS NULL`.pipe(
        Effect.andThen(touch()),
      ),
    );

  const reviewActivity = (ids: readonly number[]) =>
    run(
      Effect.gen(function* () {
        yield* entriesOf(ids);
        yield* markReviewed(ids);
        return yield* entriesOf(ids);
      }).pipe(sql.withTransaction),
    );

  /**
   * The page a move put its note under: the one the next move took it from, else where it is now.
   * As stored, so one in the trash too; null at the top.
   */
  const parentAfter = (move: ActivityEntry) =>
    Effect.gen(function* () {
      const [next] = yield* sql<{ parent: string | null }>`
        SELECT json_extract(detail, '$.previous_parent_id') AS parent FROM activity
        WHERE ${mine} AND target = ${move.target} AND id > ${move.id} AND ${sql.literal(IS_MOVE)}
        ORDER BY id LIMIT 1`;
      if (next) return next.parent;
      const [note] = yield* sql<{ parent_id: string | null }>`
        SELECT parent_id FROM notes WHERE id = ${move.target} AND ${mine}`;
      return note?.parent_id ?? null;
    });

  const viewNow = (id: string) =>
    Effect.flatMap(
      sql`SELECT name, query, layout, options FROM views WHERE id = ${id} AND ${mine}`,
      (rows): Effect.Effect<ViewSnapshot | null> =>
        rows[0]
          ? Effect.orDie(Schema.decodeUnknownEffect(SnapshotRow)(rows[0]))
          : Effect.succeed(null),
    );

  /** A view's settings right after `entry`: those the next change took it from, else its own now. */
  const viewAfter = (entry: ActivityEntry) =>
    Effect.gen(function* () {
      const rows = yield* sql`SELECT ${ENTRY} FROM activity
        WHERE ${mine} AND target = ${entry.target} AND id > ${entry.id} AND action = 'view.update'
        ORDER BY id LIMIT 1`;
      const next = rows[0] ? yield* decodeActivity(rows[0]) : undefined;
      return next?.detail?.previous ?? (yield* viewNow(entry.target));
    });

  /** Every entry, oldest first, as written to an export archive. */
  const allActivity: Effect.Effect<ActivityEntry[]> = run(
    Effect.flatMap(
      sql`SELECT ${ENTRY} FROM activity WHERE ${mine} ORDER BY created_at ASC, id ASC`,
      (rows) => Effect.forEach(rows, decodeActivity),
    ),
  );

  /**
   * Restores entries from an export archive in one transaction, skipping any already present so
   * importing the same archive twice changes nothing.
   */
  const importActivities = (entries: readonly NewActivity[]) =>
    run(
      Effect.gen(function* () {
        let created = 0;
        let skipped = 0;
        for (const entry of entries) {
          const detailJson = serializeDetail(entry.detail);
          const { client, caller, model } = originOf(entry.origin ?? {});
          const existing = yield* sql`
            SELECT 1 FROM activity
            WHERE ${mine}
              AND created_at = ${entry.created_at}
              AND author = ${entry.author}
              AND action = ${entry.action}
              AND target = ${entry.target}
              AND detail IS ${detailJson}
              AND client IS ${client}
              AND caller IS ${caller}
              AND model IS ${model}
            LIMIT 1`;
          if (existing.length) skipped++;
          else {
            // As the archive recorded it: what was done then stays then.
            yield* insert(entry, entry.created_at);
            created++;
          }
        }
        // The archive's notes and pins are written without an entry of their own, so a client that
        // polls learns of them here, even when every entry was already logged.
        yield* touch();
        return { created, skipped };
      }).pipe(sql.withTransaction),
    );

  const pageNamed = (id: string | null) =>
    id === null
      ? Effect.succeed(null)
      : Effect.map(
          sql<{ title: string }>`SELECT title FROM notes WHERE id = ${id} AND ${mine}`,
          ([page]): MovedPage => ({ id, title: page?.title ?? null }),
        );

  return {
    append,
    foldRevision,
    dropRevision,
    allActivity,
    importActivities,
    entriesOf,
    markReviewed,
    parentAfter,
    viewAfter,
    viewNow,

    /** What the store offers of the log: reading it, and marking it reviewed. */
    reads: {
      activity,
      activityCount,
      reviewActivity,
      activityEntry: (id: number) => run(Effect.map(entriesOf([id]), ([entry]) => entry!)),

      /** The pages a move took its note from and to; null for an entry that isn't one. */
      pagesOf: (entry: ActivityEntry) =>
        run(
          Effect.gen(function* () {
            const from = entry.detail?.previous_parent_id;
            if (from === undefined) return null;
            return {
              from: yield* pageNamed(from),
              to: yield* pageNamed(yield* parentAfter(entry)),
            };
          }),
        ),

      /** A view's settings before and after a change of them; null for an entry that isn't one. */
      settingsOf: (entry: ActivityEntry) =>
        run(
          Effect.gen(function* () {
            const from = entry.detail?.previous;
            return from ? { from, to: yield* viewAfter(entry) } : null;
          }),
        ),
    },
  };
};

export type ActivityLog = ReturnType<typeof makeActivity>;
