// Users and Discord-style roles (named scope bundles with rankable `position`).
// Identity (`users.id`) is separate from privilege (`users.role_id`).
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import { newId } from "@/shared/ids";
import type { Scope } from "@/shared/scopes";
import type { UserSummary } from "@/shared/users";

import { SetupClosed, UsernameTaken } from "./errors";
import { nowIso, run } from "./sql";

export type RoleRow = {
  id: string;
  name: string;
  position: number;
  scopes: Scope[];
  created_at: string;
};

type RawRoleRow = Omit<RoleRow, "scopes"> & { scopes: string };

const decodeRole = (row: RawRoleRow): RoleRow => ({
  ...row,
  scopes: JSON.parse(row.scopes) as Scope[],
});

export type UserRow = {
  id: string;
  name: string;
  username: string | null;
  password_hash: string | null;
  role_id: string;
  version: number;
  created_at: string;
};

export const ADMIN_ROLE_ID = "admin";
export const MEMBER_ROLE_ID = "member";

/**
 * The initial owner row seeded by migration 0020. Kept as a constant only so pre-existing rows
 * and old code after a revert share a valid FK default; its privilege comes from `role_id = 'admin'`.
 */
export const DEFAULT_OWNER_ID = "owner";

const USER_COLUMNS = "id, name, username, password_hash, role_id, version, created_at";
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
      WHERE u.id = ${id}`.pipe(Effect.map((rows) => Option.fromNullishOr(rows[0])));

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
          const id = newId();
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
        }),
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
            WHERE u.id = ${userId}`,
          (rows) => (rows[0] ? Option.some(decodeRole(rows[0])) : Option.none<RoleRow>()),
        ),
      ),

    createUser: (name: string, roleId: string = MEMBER_ROLE_ID) =>
      run(
        Effect.gen(function* () {
          const id = newId();
          const created_at = yield* nowIso;
          yield* sql`INSERT INTO users ${sql.insert({
            id,
            name,
            username: null,
            password_hash: null,
            role_id: roleId,
            version: 0,
            created_at,
          })}`;
          return {
            id,
            name,
            username: null,
            password_hash: null,
            role_id: roleId,
            version: 0,
            created_at,
          } satisfies UserRow;
        }),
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
            WHERE username = ${username} COLLATE NOCASE`,
          (rows) => Option.fromNullishOr(rows[0]),
        ),
      ),

    users: run(
      Effect.map(
        sql<UserRow>`SELECT ${sql.literal(USER_COLUMNS)} FROM users ORDER BY created_at, id`,
        (rows) => [...rows],
      ),
    ),

    listUsers: run(
      Effect.map(
        sql<UserSummary>`
          SELECT ${sql.literal(SUMMARY_COLUMNS)}
          FROM users u JOIN roles r ON r.id = u.role_id
          ORDER BY r.position DESC, u.created_at, u.id`,
        (rows) => [...rows],
      ),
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
