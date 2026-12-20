// Users and Discord-style roles (named scope bundles with rankable `position`).
// Identity (`users.id`) is separate from privilege (`users.role_id`).
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import { newId } from "@/shared/ids";
import type { Scope } from "@/shared/scopes";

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

const USER_COLUMNS = "id, name, role_id, version, created_at";
const ROLE_COLUMNS = "id, name, position, scopes, created_at";

export const makeUsers = (sql: SqlClient.SqlClient) => {
  const boot = crypto.randomUUID().slice(0, 8);

  const bumpVersion = (userId: string) =>
    run(Effect.asVoid(sql`UPDATE users SET version = version + 1 WHERE id = ${userId}`));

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
          yield* sql`INSERT INTO users ${sql.insert({ id, name, role_id: roleId, version: 0, created_at })}`;
          return { id, name, role_id: roleId, version: 0, created_at } satisfies UserRow;
        }),
      ),

    getUser: (id: string) =>
      run(
        Effect.map(
          sql<UserRow>`SELECT ${sql.literal(USER_COLUMNS)} FROM users WHERE id = ${id}`,
          (rows) => Option.fromNullishOr(rows[0]),
        ),
      ),

    users: run(
      Effect.map(
        sql<UserRow>`SELECT ${sql.literal(USER_COLUMNS)} FROM users ORDER BY created_at, id`,
        (rows) => [...rows],
      ),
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
