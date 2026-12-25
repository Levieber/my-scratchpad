// Links that let someone set a new password without the old one: at most one per account, kept as
// a hash, used once. `created_by` is who made it, or null when the server's own command did.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import type { OpenReset } from "@/modules/access/domain/schemas";
import { linkStatus, RESET_LASTS_MS } from "@/modules/access/domain/users";
import { ResetExpired, ResetNotFound } from "@/shared/storage/errors";
import { run } from "@/shared/storage/sql";

type ResetRow = {
  user_id: string;
  username: string;
  created_by: string | null;
  expires_at: string;
  used_at: string | null;
};

const isoAt = (ms: number) => new Date(ms).toISOString();

export const makePasswordResets = (sql: SqlClient.SqlClient) => {
  // A link is only as good as whoever made it: it opens nothing once they are removed, or no
  // longer rank above the account.
  const HONOURED = sql.literal(`
        FROM password_resets p
        JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL
        JOIN roles r ON r.id = u.role_id
        LEFT JOIN users c ON c.id = p.created_by AND c.deleted_at IS NULL
        LEFT JOIN roles cr ON cr.id = c.role_id
        WHERE (p.created_by IS NULL OR cr.position > r.position)`);

  const readReset = (tokenHash: string) =>
    Effect.gen(function* () {
      const [row] = yield* sql<ResetRow>`
        SELECT p.user_id, u.username, p.created_by, p.expires_at, p.used_at
        ${HONOURED} AND p.token_hash = ${tokenHash}`;
      const now = isoAt(yield* Clock.currentTimeMillis);
      return Option.map(Option.fromNullishOr(row), (reset) => ({
        ...reset,
        status: linkStatus(reset, now),
      }));
    });

  return {
    /** Makes the account's link, in place of any it had; answers when it expires. */
    createReset: (input: { user_id: string; token_hash: string; created_by: string | null }) =>
      run(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const expires_at = isoAt(now + RESET_LASTS_MS);
          const row = { ...input, created_at: isoAt(now), expires_at, used_at: null };
          yield* sql`INSERT OR REPLACE INTO password_resets ${sql.insert(row)}`;
          return expires_at;
        }),
      ),

    /** Every account's link that can still be used, the next to expire first. */
    openResets: run(
      Effect.gen(function* () {
        const now = isoAt(yield* Clock.currentTimeMillis);
        return yield* sql<OpenReset>`
          SELECT p.user_id, u.name, u.username, r.position AS role_position,
            c.name AS created_by_name, p.created_at, p.expires_at
          ${HONOURED} AND p.used_at IS NULL AND p.expires_at > ${now}
          ORDER BY p.expires_at, p.user_id`;
      }),
    ),

    /** Ends the account's link before anyone uses it. */
    revokeReset: (userId: string) =>
      run(
        Effect.gen(function* () {
          const ended = yield* sql`DELETE FROM password_resets
            WHERE user_id = ${userId} AND used_at IS NULL RETURNING user_id`;
          return ended.length ? undefined : yield* new ResetNotFound();
        }),
      ),

    findReset: (tokenHash: string) => run(readReset(tokenHash)),

    /** Spends the link: sets the password and signs out every session the account has. */
    acceptReset: (tokenHash: string, passwordHash: string) =>
      run(
        Effect.gen(function* () {
          const found = yield* readReset(tokenHash);
          if (Option.isNone(found)) return yield* new ResetNotFound();
          const { user_id, username, created_by, status } = found.value;
          if (status !== "valid") return yield* new ResetExpired();
          yield* sql`UPDATE password_resets SET used_at = ${isoAt(yield* Clock.currentTimeMillis)}
            WHERE user_id = ${user_id}`;
          yield* sql`UPDATE users SET password_hash = ${passwordHash} WHERE id = ${user_id}`;
          yield* sql`DELETE FROM sessions WHERE owner_id = ${user_id}`;
          return { user_id, username, created_by };
        }).pipe(sql.withTransaction),
      ),
  };
};
