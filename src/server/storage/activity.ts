// The activity log: every write recorded in SQLite, newest first on read and oldest first on export.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import type { ActivityAction, ActivityDetail, ActivityEntry } from "@/shared/activity";
import {
  ActivityDetail as ActivityDetailSchema,
  ActivityEntry as ActivityEntrySchema,
} from "@/shared/domain";

import { run } from "./sql";

export type ActivityQuery = {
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
};

const StoredDetail = Schema.NullOr(Schema.fromJsonString(ActivityDetailSchema));
const ActivityRow = Schema.Struct({
  ...ActivityEntrySchema.fields,
  detail: StoredDetail,
});
const decodeActivity = (row: unknown): Effect.Effect<ActivityEntry> =>
  Schema.decodeUnknownEffect(ActivityRow)(row).pipe(Effect.orDie);

const serializeDetail = (detail: ActivityDetail | null | undefined) =>
  detail === null || detail === undefined ? null : JSON.stringify(detail);

export const makeActivity = (sql: SqlClient.SqlClient) => {
  /** Low-level insert for callers already inside a write transaction. */
  const append = ({
    created_at,
    author,
    action,
    target,
    detail = null,
    reviewed_at = null,
  }: NewActivity) =>
    sql`INSERT INTO activity ${sql.insert({
      created_at,
      author,
      action,
      target,
      detail: serializeDetail(detail),
      reviewed_at,
    })}`.pipe(Effect.asVoid);

  const findByRevision = (target: string, revisionId: number) =>
    Effect.flatMap(
      sql`SELECT * FROM activity
          WHERE target = ${target} AND json_extract(detail, '$.revision_id') = ${revisionId}
          ORDER BY id DESC LIMIT 1`,
      (rows) => (rows[0] ? decodeActivity(rows[0]) : Effect.succeed(undefined)),
    );

  /**
   * Keeps folded edits (same author within the revision window) as one activity entry, matching
   * `note_revisions`. If the revision predates the activity log, starts an entry for it.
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
    yield* sql`UPDATE activity SET ${sql.update({
      created_at: updatedAt,
      detail: serializeDetail(detail),
    })} WHERE id = ${existing.id}`;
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
    const parent = existing?.detail?.previous_parent_id ?? previousParentId;
    if (existing) {
      if (parent !== undefined) {
        yield* sql`UPDATE activity SET ${sql.update({
          created_at: updatedAt,
          detail: serializeDetail({ previous_parent_id: parent }),
        })} WHERE id = ${existing.id}`;
      } else {
        yield* sql`DELETE FROM activity WHERE id = ${existing.id}`;
      }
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

  const activity = ({
    author,
    since,
    target,
    reviewed,
    limit = 50,
    offset = 0,
  }: ActivityQuery = {}): Effect.Effect<ActivityEntry[]> => {
    const where = [];
    if (author)
      where.push(
        author.toLowerCase() === "agent"
          ? sql`author <> 'human'`
          : sql`lower(author) = ${author.toLowerCase()}`,
      );
    if (since) where.push(sql`created_at >= ${since}`);
    if (target) where.push(sql`target = ${target}`);
    if (reviewed !== undefined)
      where.push(reviewed ? sql`reviewed_at IS NOT NULL` : sql`reviewed_at IS NULL`);
    const filter = where.length ? sql`WHERE ${sql.and(where)}` : sql.literal("");
    return run(
      Effect.flatMap(
        sql`SELECT * FROM activity ${filter}
            ORDER BY created_at DESC, id DESC
            LIMIT ${Math.max(1, Math.min(limit, 500))} OFFSET ${Math.max(0, offset)}`,
        (rows) => Effect.forEach(rows, decodeActivity),
      ),
    );
  };

  /** Every entry, oldest first, as written to an export archive. */
  const allActivity: Effect.Effect<ActivityEntry[]> = run(
    Effect.flatMap(sql`SELECT * FROM activity ORDER BY created_at ASC, id ASC`, (rows) =>
      Effect.forEach(rows, decodeActivity),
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
          const existing = yield* sql`
            SELECT 1 FROM activity
            WHERE created_at = ${entry.created_at}
              AND author = ${entry.author}
              AND action = ${entry.action}
              AND target = ${entry.target}
              AND detail IS ${detailJson}
            LIMIT 1`;
          if (existing.length) skipped++;
          else {
            yield* append(entry);
            created++;
          }
        }
        return { created, skipped };
      }).pipe(sql.withTransaction),
    );

  return { append, foldRevision, dropRevision, activity, allActivity, importActivities };
};

export type ActivityLog = ReturnType<typeof makeActivity>;
