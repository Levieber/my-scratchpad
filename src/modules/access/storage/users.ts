// Users and Discord-style roles (named scope bundles with rankable `position`).
// Identity (`users.id`) is separate from privilege (`users.role_id`).
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import type { RemovedUser } from "@/modules/access/domain/schemas";
import { SCOPES, type Scope } from "@/modules/access/domain/scopes";
import { erasedAt, erasureCutoff, type UserSummary } from "@/modules/access/domain/users";
import { LastAdmin, SetupClosed, UsernameTaken, UserNotFound } from "@/shared/storage/errors";
import { freeId } from "@/shared/storage/free-id";
import { nowIso, run } from "@/shared/storage/sql";

export type RoleRow = {
  id: string;
  name: string;
  position: number;
  scopes: Scope[];
  created_at: string;
};

type RawRoleRow = Omit<RoleRow, "scopes"> & { scopes: string };

const KNOWN_SCOPES = new Set<string>(SCOPES);

const decodeRole = (row: RawRoleRow): RoleRow => ({
  ...row,
  scopes: (JSON.parse(row.scopes) as string[]).filter((s): s is Scope => KNOWN_SCOPES.has(s)),
});

export type UserRow = {
  id: string;
  name: string;
  username: string | null;
  password_hash: string | null;
  role_id: string;
  version: number;
  created_at: string;
  deleted_at: string | null;
};

export const ADMIN_ROLE_ID = "admin";
export const MEMBER_ROLE_ID = "member";

/**
 * The initial owner row seeded by migration 0020. Kept as a constant only so pre-existing rows
 * and old code after a revert share a valid FK default; its privilege comes from `role_id = 'admin'`.
 */
export const DEFAULT_OWNER_ID = "owner";

const USER_COLUMNS = "id, name, username, password_hash, role_id, version, created_at, deleted_at";
const ROLE_COLUMNS = "id, name, position, scopes, created_at";
const SUMMARY_COLUMNS =
  "u.id, u.name, u.username, u.role_id, r.name AS role_name, r.position AS role_position, u.created_at";

export const makeUsers = (sql: SqlClient.SqlClient) => {
  const boot = crypto.randomUUID().slice(0, 8);

  const bumpVersion = (userId: string) =>
    run(Effect.asVoid(sql`UPDATE users SET version = version + 1 WHERE id = ${userId}`));

  const readSummary = (id: string) =>
    sql<UserSummary>`
      SELECT ${sql.literal(SUMMARY_COLUMNS)}
      FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.id = ${id} AND u.deleted_at IS NULL`.pipe(
      Effect.map((rows) => Option.fromNullishOr(rows[0])),
    );

  const purgeUserRows = (userId: string) =>
    Effect.gen(function* () {
      yield* sql`DELETE FROM shares WHERE note_id IN (SELECT id FROM notes WHERE owner_id = ${userId})`;
      yield* sql`DELETE FROM pins WHERE note_id IN (SELECT id FROM notes WHERE owner_id = ${userId})`;
      yield* sql`DELETE FROM note_revisions WHERE note_id IN (SELECT id FROM notes WHERE owner_id = ${userId})`;
      yield* sql`DELETE FROM notes WHERE owner_id = ${userId}`;
      yield* sql`DELETE FROM views WHERE owner_id = ${userId}`;
      yield* sql`DELETE FROM activity WHERE owner_id = ${userId}`;
      yield* sql`DELETE FROM sessions WHERE owner_id = ${userId}`;
      yield* sql`DELETE FROM oauth_tokens WHERE grant_id IN (SELECT id FROM oauth_grants WHERE owner_id = ${userId})`;
      yield* sql`DELETE FROM oauth_grants WHERE owner_id = ${userId}`;
      yield* sql`DELETE FROM oauth_codes WHERE owner_id = ${userId}`;
      yield* sql`DELETE FROM personal_tokens WHERE owner_id = ${userId}`;
      yield* sql`DELETE FROM invites WHERE created_by = ${userId}`;
      yield* sql`UPDATE invites SET used_by = NULL WHERE used_by = ${userId}`;
      yield* sql`INSERT INTO file_deletions (user_id, requested_at) VALUES (${userId}, ${yield* nowIso})
        ON CONFLICT(user_id) DO NOTHING`;
      yield* sql`DELETE FROM users WHERE id = ${userId}`;
    });

  return {
    roles: run(
      Effect.map(
        sql<RawRoleRow>`SELECT ${sql.literal(ROLE_COLUMNS)} FROM roles ORDER BY position DESC, id`,
        (rows) => rows.map(decodeRole),
      ),
    ),

    createRole: (input: { name: string; position: number; scopes: readonly Scope[] }) =>
      run(
        Effect.gen(function* () {
          const id = yield* freeId(sql, "roles");
          const created_at = yield* nowIso;
          const scopes = [...new Set(input.scopes)];
          yield* sql`INSERT INTO roles ${sql.insert({
            id,
            name: input.name,
            position: input.position,
            scopes: JSON.stringify(scopes),
            created_at,
          })}`;
          return {
            id,
            name: input.name,
            position: input.position,
            scopes,
            created_at,
          } satisfies RoleRow;
        }).pipe(sql.withTransaction),
      ),

    getRole: (id: string) =>
      run(
        Effect.map(
          sql<RawRoleRow>`SELECT ${sql.literal(ROLE_COLUMNS)} FROM roles WHERE id = ${id}`,
          (rows) => (rows[0] ? Option.some(decodeRole(rows[0])) : Option.none<RoleRow>()),
        ),
      ),

    roleOf: (userId: string) =>
      run(
        Effect.map(
          sql<RawRoleRow>`
            SELECT r.id, r.name, r.position, r.scopes, r.created_at
            FROM roles r JOIN users u ON u.role_id = r.id
            WHERE u.id = ${userId} AND u.deleted_at IS NULL`,
          (rows) => (rows[0] ? Option.some(decodeRole(rows[0])) : Option.none<RoleRow>()),
        ),
      ),

    createUser: (name: string, roleId: string = MEMBER_ROLE_ID) =>
      run(
        Effect.gen(function* () {
          const id = yield* freeId(sql, "users");
          const created_at = yield* nowIso;
          yield* sql`INSERT INTO users ${sql.insert({
            id,
            name,
            username: null,
            password_hash: null,
            role_id: roleId,
            version: 0,
            created_at,
            deleted_at: null,
          })}`;
          return {
            id,
            name,
            username: null,
            password_hash: null,
            role_id: roleId,
            version: 0,
            created_at,
            deleted_at: null,
          } satisfies UserRow;
        }).pipe(sql.withTransaction),
      ),

    getUser: (id: string) =>
      run(
        Effect.map(
          sql<UserRow>`SELECT ${sql.literal(USER_COLUMNS)} FROM users WHERE id = ${id}`,
          (rows) => Option.fromNullishOr(rows[0]),
        ),
      ),

    userSummary: (id: string) => run(readSummary(id)),

    userByUsername: (username: string) =>
      run(
        Effect.map(
          sql<UserRow>`
            SELECT ${sql.literal(USER_COLUMNS)} FROM users
            WHERE username = ${username} COLLATE NOCASE AND deleted_at IS NULL`,
          (rows) => Option.fromNullishOr(rows[0]),
        ),
      ),

    users: run(
      Effect.map(
        sql<UserRow>`SELECT ${sql.literal(USER_COLUMNS)} FROM users WHERE deleted_at IS NULL ORDER BY created_at, id`,
        (rows) => [...rows],
      ),
    ),

    listUsers: run(
      Effect.map(
        sql<UserSummary>`
          SELECT ${sql.literal(SUMMARY_COLUMNS)}
          FROM users u JOIN roles r ON r.id = u.role_id
          WHERE u.deleted_at IS NULL
          ORDER BY r.position DESC, u.created_at, u.id`,
        (rows) => [...rows],
      ),
    ),

    /** The accounts with a password that nobody ranks above. */
    topUsers: run(
      Effect.map(
        sql<UserSummary>`
          SELECT ${sql.literal(SUMMARY_COLUMNS)}
          FROM users u JOIN roles r ON r.id = u.role_id
          WHERE u.deleted_at IS NULL AND u.password_hash IS NOT NULL
          ORDER BY r.position DESC, u.created_at, u.id`,
        (rows) => rows.filter((user) => user.role_position === rows[0]?.role_position),
      ),
    ),

    /**
     * Replaces the password that `from` is the hash of, signs out every session but `keep`, and ends
     * a reset link nobody needs any more.
     * False, changing nothing, when the password is no longer that one: another change won.
     */
    changePassword: (input: { userId: string; from: string; to: string; keep?: string }) =>
      run(
        Effect.gen(function* () {
          const changed = yield* sql`UPDATE users SET password_hash = ${input.to}
            WHERE id = ${input.userId} AND password_hash = ${input.from} AND deleted_at IS NULL
            RETURNING id`;
          if (!changed.length) return false;
          yield* sql`DELETE FROM sessions
            WHERE owner_id = ${input.userId} AND id <> ${input.keep ?? ""}`;
          yield* sql`DELETE FROM password_resets WHERE user_id = ${input.userId}`;
          return true;
        }).pipe(sql.withTransaction),
      ),

    /**
     * Removes an active user: revokes sessions, OAuth grants/codes, and public shares immediately,
     * queues deletion of their per-user backups, and either soft-deletes (`deleted_at`, keeping
     * their username reserved until purge) or purges all rows right away when `purge` is true.
     */
    removeUser: (targetId: string, options: { purge?: boolean } = {}) =>
      run(
        Effect.gen(function* () {
          const [target] = yield* sql<{ id: string; role_id: string }>`
            SELECT id, role_id FROM users WHERE id = ${targetId} AND deleted_at IS NULL`;
          if (!target) return yield* new UserNotFound();
          if (target.role_id === ADMIN_ROLE_ID) {
            const [admins] = yield* sql<{ n: number }>`
              SELECT COUNT(*) AS n FROM users WHERE role_id = ${ADMIN_ROLE_ID} AND deleted_at IS NULL`;
            if ((admins?.n ?? 0) <= 1) return yield* new LastAdmin();
          }
          const now = yield* nowIso;
          yield* sql`DELETE FROM sessions WHERE owner_id = ${targetId}`;
          yield* sql`DELETE FROM oauth_tokens WHERE grant_id IN (SELECT id FROM oauth_grants WHERE owner_id = ${targetId})`;
          yield* sql`DELETE FROM oauth_grants WHERE owner_id = ${targetId}`;
          yield* sql`DELETE FROM oauth_codes WHERE owner_id = ${targetId}`;
          yield* sql`DELETE FROM personal_tokens WHERE owner_id = ${targetId}`;
          yield* sql`DELETE FROM shares WHERE note_id IN (SELECT id FROM notes WHERE owner_id = ${targetId})`;
          yield* sql`DELETE FROM password_resets WHERE user_id = ${targetId}`;
          yield* sql`INSERT INTO backup_deletions (user_id, requested_at)
            VALUES (${targetId}, ${now})
            ON CONFLICT(user_id) DO NOTHING`;
          if (options.purge) yield* purgeUserRows(targetId);
          else yield* sql`UPDATE users SET deleted_at = ${now} WHERE id = ${targetId}`;
          return undefined;
        }).pipe(sql.withTransaction),
      ),

    /** The removed accounts that can still be restored, the next to be erased first. */
    removedUsers: run(
      Effect.gen(function* () {
        const cutoff = erasureCutoff(yield* Clock.currentTimeMillis);
        const rows = yield* sql<Omit<RemovedUser, "erased_at">>`
          SELECT ${sql.literal(SUMMARY_COLUMNS)}, u.deleted_at
          FROM users u JOIN roles r ON r.id = u.role_id
          WHERE u.deleted_at > ${cutoff}
          ORDER BY u.deleted_at, u.id`;
        return rows.map((row) => ({ ...row, erased_at: erasedAt(row.deleted_at) }));
      }),
    ),

    /**
     * Makes a removed account active again, with the rows and the password it had. Its trash and its
     * unused files have the days left that they had then: nobody could rescue anything meanwhile.
     * The deletion of its earlier backups, if still queued, is dropped: run later, it would take the
     * new ones too.
     */
    restoreUser: (targetId: string) =>
      run(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const [removed] = yield* sql<{ deleted_at: string }>`SELECT deleted_at FROM users
            WHERE id = ${targetId} AND deleted_at > ${erasureCutoff(now)}`;
          if (!removed) return yield* new UserNotFound();
          yield* sql`UPDATE users SET deleted_at = NULL, version = version + 1 WHERE id = ${targetId}`;
          const away = `+${(now - Date.parse(removed.deleted_at)) / 1000} seconds`;
          for (const table of ["notes", "views"])
            // A date SQLite can't read would become NULL, which is out of the trash.
            yield* sql`UPDATE ${sql(table)} SET deleted_at =
                COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at, ${away}), deleted_at)
              WHERE owner_id = ${targetId} AND deleted_at IS NOT NULL`;
          yield* sql`UPDATE files SET unused_at =
              COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ', unused_at, ${away}), unused_at)
            WHERE owner_id = ${targetId} AND unused_at IS NOT NULL`;
          yield* sql`DELETE FROM backup_deletions WHERE user_id = ${targetId}`;
          return undefined;
        }).pipe(sql.withTransaction),
      ),

    pendingBackupDeletions: run(
      Effect.map(
        sql<{ user_id: string }>`SELECT user_id FROM backup_deletions ORDER BY requested_at`,
        (rows) => rows.map((r) => r.user_id),
      ),
    ),

    clearBackupDeletion: (userId: string) =>
      run(Effect.asVoid(sql`DELETE FROM backup_deletions WHERE user_id = ${userId}`)),

    /** Permanently deletes soft-deleted users whose recovery window has elapsed. */
    purgeExpiredUsers: (cutoffIso: string) =>
      run(
        Effect.gen(function* () {
          const due = yield* sql<{ id: string }>`
            SELECT id FROM users WHERE deleted_at IS NOT NULL AND deleted_at <= ${cutoffIso}`;
          for (const row of due) yield* purgeUserRows(row.id);
          return due.length;
        }).pipe(sql.withTransaction),
      ),

    /** True while no user has credentials set yet (first-run setup is still open). */
    needsSetup: run(
      Effect.map(
        sql<{ id: string }>`SELECT id FROM users WHERE password_hash IS NOT NULL LIMIT 1`,
        (rows) => rows.length === 0,
      ),
    ),

    /**
     * Claims the seeded `owner` row once with username/password credentials. Runs inside a single
     * transaction so concurrent requests cannot claim twice.
     */
    setupOwner: (input: { username: string; passwordHash: string; name?: string }) =>
      run(
        Effect.gen(function* () {
          const configured = yield* sql<{ id: string }>`
            SELECT id FROM users WHERE password_hash IS NOT NULL LIMIT 1`;
          if (configured.length > 0) return yield* new SetupClosed();
          const taken = yield* sql<{ id: string }>`
            SELECT id FROM users WHERE username = ${input.username} COLLATE NOCASE LIMIT 1`;
          if (taken.length > 0) return yield* new UsernameTaken();
          const updated = input.name
            ? yield* sql`
                UPDATE users
                SET username = ${input.username}, password_hash = ${input.passwordHash}, name = ${input.name}
                WHERE id = ${DEFAULT_OWNER_ID} AND password_hash IS NULL
                RETURNING id`
            : yield* sql`
                UPDATE users
                SET username = ${input.username}, password_hash = ${input.passwordHash}
                WHERE id = ${DEFAULT_OWNER_ID} AND password_hash IS NULL
                RETURNING id`;
          if (updated.length === 0) return yield* new SetupClosed();
          const summary = yield* readSummary(DEFAULT_OWNER_ID);
          return Option.getOrThrow(summary);
        }).pipe(sql.withTransaction),
      ),

    bumpVersion,

    /**
     * Per-user poll ETag version: moves only when `userId`'s data changes, so another user's writes
     * never bust this user's 304 cache or reveal write timing.
     */
    userVersion: (userId: string) =>
      run(
        Effect.map(
          sql<{ version: number }>`SELECT version FROM users WHERE id = ${userId}`,
          (rows) => `${boot}-${rows[0]?.version ?? 0}`,
        ),
      ),
  };
};
