// Single-use expiring invite links carrying a role. Only token hashes are stored.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import type { InviteStatus, InviteSummary, UserSummary } from "@/modules/access/domain/users";
import { newId } from "@/shared/domain/ids";
import { InviteExpired, InviteNotFound, UsernameTaken } from "@/shared/storage/errors";
import { nowIso, run } from "@/shared/storage/sql";

type RawInviteRow = Omit<InviteSummary, "status">;

const statusOf = (row: RawInviteRow, nowIsoString: string): InviteStatus =>
  row.used_at !== null ? "used" : row.expires_at <= nowIsoString ? "expired" : "valid";

const toSummary = (row: RawInviteRow, nowIsoString: string): InviteSummary => ({
  ...row,
  status: statusOf(row, nowIsoString),
});

const INVITE_SELECT = `
  SELECT
    i.id,
    i.role_id,
    r.name AS role_name,
    r.position AS role_position,
    i.created_by,
    COALESCE(u.username, u.name) AS created_by_name,
    i.created_at,
    i.expires_at,
    i.used_at
  FROM invites i
  JOIN roles r ON r.id = i.role_id
  JOIN users u ON u.id = i.created_by`;

export const makeInvites = (sql: SqlClient.SqlClient) => {
  const currentIso = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString());

  return {
    createInvite: (input: {
      tokenHash: string;
      roleId: string;
      createdBy: string;
      expiresAt: string;
    }) =>
      run(
        Effect.gen(function* () {
          const id = newId();
          const created_at = yield* nowIso;
          yield* sql`INSERT INTO invites ${sql.insert({
            id,
            token_hash: input.tokenHash,
            role_id: input.roleId,
            created_by: input.createdBy,
            expires_at: input.expiresAt,
            used_at: null,
            used_by: null,
            created_at,
          })}`;
          const [row] = yield* sql<RawInviteRow>`
            ${sql.literal(INVITE_SELECT)} WHERE i.id = ${id}`;
          return toSummary(row!, created_at);
        }),
      ),

    listInvites: run(
      Effect.gen(function* () {
        const now = yield* currentIso;
        const rows = yield* sql<RawInviteRow>`
          ${sql.literal(INVITE_SELECT)} ORDER BY i.created_at DESC, i.id`;
        return rows.map((row) => toSummary(row, now));
      }),
    ),

    getInvite: (id: string) =>
      run(
        Effect.gen(function* () {
          const now = yield* currentIso;
          const [row] = yield* sql<RawInviteRow>`
            ${sql.literal(INVITE_SELECT)} WHERE i.id = ${id}`;
          return row ? Option.some(toSummary(row, now)) : Option.none<InviteSummary>();
        }),
      ),

    findInviteByHash: (tokenHash: string) =>
      run(
        Effect.gen(function* () {
          const now = yield* currentIso;
          const [row] = yield* sql<RawInviteRow>`
            ${sql.literal(INVITE_SELECT)} WHERE i.token_hash = ${tokenHash}`;
          return row ? Option.some(toSummary(row, now)) : Option.none<InviteSummary>();
        }),
      ),

    revokeInvite: (id: string) =>
      run(
        Effect.gen(function* () {
          const removed = yield* sql`
            DELETE FROM invites WHERE id = ${id} AND used_at IS NULL RETURNING id`;
          if (removed.length === 0) return yield* new InviteNotFound();
          return undefined;
        }),
      ),

    /**
     * Atomically consumes an invite, creates the user with the invite's role, and returns the new
     * user's public summary. Rejects concurrent double-accepts inside the same transaction.
     */
    acceptInvite: (
      tokenHash: string,
      input: { username: string; name: string; passwordHash: string },
    ) =>
      run(
        Effect.gen(function* () {
          const now = yield* nowIso;
          const [invite] = yield* sql<{
            id: string;
            role_id: string;
            expires_at: string;
            used_at: string | null;
          }>`SELECT id, role_id, expires_at, used_at FROM invites WHERE token_hash = ${tokenHash}`;
          if (!invite) return yield* new InviteNotFound();
          if (invite.used_at !== null || invite.expires_at <= now)
            return yield* new InviteExpired();
          const taken = yield* sql<{ id: string }>`
            SELECT id FROM users WHERE username = ${input.username} COLLATE NOCASE LIMIT 1`;
          if (taken.length > 0) return yield* new UsernameTaken();
          const userId = newId();
          yield* sql`INSERT INTO users ${sql.insert({
            id: userId,
            name: input.name,
            username: input.username,
            password_hash: input.passwordHash,
            role_id: invite.role_id,
            version: 0,
            created_at: now,
          })}`;
          const claimed = yield* sql`
            UPDATE invites SET used_at = ${now}, used_by = ${userId}
            WHERE id = ${invite.id} AND used_at IS NULL
            RETURNING id`;
          if (claimed.length === 0) return yield* new InviteExpired();
          const [summary] = yield* sql<UserSummary>`
            SELECT
              u.id,
              u.name,
              u.username,
              u.role_id,
              r.name AS role_name,
              r.position AS role_position,
              u.created_at
            FROM users u JOIN roles r ON r.id = u.role_id
            WHERE u.id = ${userId}`;
          return summary!;
        }).pipe(sql.withTransaction),
      ),
  };
};
