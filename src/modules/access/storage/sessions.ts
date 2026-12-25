// Signed-in browsers: what each one's cookie hashes to, and when it was last used. A session ends
// by being removed; there is no trash for a credential.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import { SESSION_DAYS } from "@/modules/access/domain/sessions";
import { SessionNotFound } from "@/shared/storage/errors";
import { freeId } from "@/shared/storage/free-id";
import { nowIso, run } from "@/shared/storage/sql";

// Every write moves the store's version, which every poll's ETag is made of, so a use is written
// down at most this often. Small beside SESSION_DAYS.
const TOUCH_AFTER = 60 * 60 * 1000;

export type SessionRow = {
  id: string;
  owner_id: string;
  user_agent: string;
  created_at: string;
  last_used_at: string;
};

const COLUMNS = "id, owner_id, user_agent, created_at, last_used_at";

const ago = (ms: number) =>
  Effect.map(Clock.currentTimeMillis, (now) => new Date(now - ms).toISOString());

export const makeSessions = (sql: SqlClient.SqlClient) => {
  // Sessions last used at or before this have ended.
  const ended = ago(SESSION_DAYS * 24 * 60 * 60 * 1000);

  return {
    /**
     * Also forgets the sessions that have ended, so they don't pile up. False, opening none, when
     * the password that was checked, given by its hash, is no longer the account's: checking takes
     * long enough for a change to land meanwhile, which signs out every session there is by then.
     */
    createSession: (
      tokenHash: string,
      userAgent: string,
      ownerId: string,
      checkedPassword: string,
    ) =>
      run(
        Effect.gen(function* () {
          const same = yield* sql`SELECT 1 FROM users
            WHERE id = ${ownerId} AND password_hash = ${checkedPassword} AND deleted_at IS NULL`;
          if (!same.length) return false;
          yield* sql`DELETE FROM sessions WHERE last_used_at <= ${yield* ended}`;
          const now = yield* nowIso;
          yield* sql`INSERT INTO sessions ${sql.insert({
            id: yield* freeId(sql, "sessions"),
            owner_id: ownerId,
            token_hash: tokenHash,
            user_agent: userAgent,
            created_at: now,
            last_used_at: now,
          })}`;
          return true;
        }).pipe(sql.withTransaction),
      ),

    /**
     * The live session with this hash, counted as used; `touched` when that was written down, so
     * its expiry moved.
     */
    useSession: (tokenHash: string) =>
      run(
        Effect.gen(function* () {
          const [row] = yield* sql<SessionRow>`
            SELECT ${sql.literal(COLUMNS)} FROM sessions
            WHERE token_hash = ${tokenHash} AND last_used_at > ${yield* ended}`;
          if (!row) return Option.none<SessionRow & { touched: boolean }>();
          const touched = row.last_used_at <= (yield* ago(TOUCH_AFTER));
          if (!touched) return Option.some({ ...row, touched });
          const now = yield* nowIso;
          yield* sql`UPDATE sessions SET last_used_at = ${now} WHERE id = ${row.id}`;
          return Option.some({ ...row, last_used_at: now, touched });
        }),
      ),

    /** Every live session of `ownerId`, the last used first. */
    sessionsFor: (ownerId: string) =>
      run(
        Effect.flatMap(
          ended,
          (before) =>
            sql<SessionRow>`SELECT ${sql.literal(COLUMNS)} FROM sessions
                          WHERE owner_id = ${ownerId} AND last_used_at > ${before}
                          ORDER BY last_used_at DESC, id`,
        ),
      ),

    revokeSessionFor: (ownerId: string, id: string) =>
      run(
        Effect.gen(function* () {
          const removed = yield* sql`DELETE FROM sessions
            WHERE owner_id = ${ownerId} AND id = ${id} AND last_used_at > ${yield* ended} RETURNING id`;
          return removed.length ? undefined : yield* new SessionNotFound();
        }),
      ),

    /** Signing out: succeeds when there is no such session. */
    endSession: (tokenHash: string) =>
      run(Effect.asVoid(sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`)),
  };
};
