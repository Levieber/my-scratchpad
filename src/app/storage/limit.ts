// How a limited credential's reads are held to its notes. While one is answered, every statement
// starts by naming stand-ins that take the place of the tables, so no query, however it is
// written, reads past them, and an unlimited request's queries are left as they are.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";
import { CurrentTransformer, type Transformer } from "effect/sql/Statement";

import type { TokenLimit } from "@/modules/access/domain/schemas";

/** The limit of the credential being answered; null for one that reaches the whole account. */
export const Limit = Context.Reference<TokenLimit | null>("pad/storage/Limit", {
  defaultValue: () => null,
});

/** Read through a stand-in that holds only what the limit lets through. */
export const STOOD_IN = ["notes", "files"] as const;

/**
 * Read as they are: `users` for the account's version, `pins` and the full-text index because
 * their rows say nothing until they are joined to a note.
 */
export const READ_AS_THEY_ARE = ["users", "pins", "notes_fts"] as const;

/** Empty to a limited credential. A new table belongs in one of these three lists. */
export const EMPTIED = [
  "activity",
  "backup_deletions",
  "file_deletions",
  "file_parts",
  "invites",
  "note_revisions",
  "oauth_clients",
  "oauth_codes",
  "oauth_grants",
  "oauth_tokens",
  "onboarding",
  "password_resets",
  "personal_tokens",
  "rate_limits",
  "roles",
  "sessions",
  "shares",
  "stray_files",
  "user_oauth_redirects",
  "views",
] as const;

const READS = /^\s*(SELECT|WITH)\b/i;
const WRITES = /\b(INSERT|UPDATE|DELETE)\b/i;
const WITH = /^\s*WITH\s+(RECURSIVE\s+)?/i;

// NOT MATERIALIZED reads through a stand-in to the table's own indexes. The checks on a note are in
// a CASE, which leaves choosing an index to the query's own conditions: were these repeated beside
// them, SQLite would read every note of the account for each it looks up by id. `mentions` is read
// once, not once for each file. GLOB ends a file's id where its address does, so one id that starts
// another isn't opened by it. `main.` is the table itself, which its stand-in would otherwise name.
const standIns = (sql: SqlClient.SqlClient, { tag }: TokenLimit, userId: string) => sql`
  notes AS NOT MATERIALIZED (
    SELECT t.rowid AS rowid, t.* FROM main.notes t
    WHERE CASE WHEN t.owner_id = ${userId} AND t.deleted_at IS NULL
      THEN EXISTS (SELECT 1 FROM json_each(t.tags) WHERE value = ${tag.toLowerCase()}) END),
  mentions AS MATERIALIZED (
    SELECT title || ' ' || body || ' ' AS text FROM notes
    WHERE owner_id = ${userId} AND instr(title || ' ' || body, '/api/files/') > 0),
  files AS NOT MATERIALIZED (
    SELECT f.* FROM main.files f
    WHERE f.owner_id = ${userId} AND f.stored_at IS NOT NULL AND f.removed_at IS NULL
      AND EXISTS (SELECT 1 FROM mentions
        WHERE instr(text, '/api/files/' || f.id) > 0
          AND text GLOB '*/api/files/' || f.id || '[^A-Za-z0-9_-]*')),
  ${sql.literal(EMPTIED.map((table) => `${table} AS (SELECT * FROM main.${table} WHERE 0)`).join(", "))}`;

const throughStandIns = (
  client: SqlClient.SqlClient,
  limit: TokenLimit,
  userId: string,
): Transformer => {
  const [named, values] = standIns(client, limit, userId).compile();
  return (statement, sql) =>
    Effect.sync(() => {
      const [text, params] = statement.compile();
      // Its scopes already keep a limited credential from every write: one here is a bug.
      if (!READS.test(text) || WRITES.test(text))
        throw new Error("A limited credential's request tried to write");
      const rest = WITH.test(text) ? text.replace(WITH, ", ") : ` ${text}`;
      return sql.unsafe(`WITH RECURSIVE ${named}${rest}`, [...values, ...params]);
    });
};

/** Runs `effect` for a credential limited to `limit` in `userId`'s account. */
export const within =
  (sql: SqlClient.SqlClient, limit: TokenLimit, userId: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(Limit, limit),
      Effect.provideService(CurrentTransformer, throughStandIns(sql, limit, userId)),
    );

/** For what reads another database than the account's, whoever asked. */
export const withoutLimit = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provideService(Limit, null),
    Effect.provideService(CurrentTransformer, undefined),
  );
