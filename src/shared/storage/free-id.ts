// The ids the server gives. Made by what the fiber holds, so a test can hand out ones that repeat.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { newId } from "@/shared/domain/ids";

export const MakeId = Context.Reference<() => string>("pad/storage/MakeId", {
  defaultValue: () => newId,
});

type Table =
  | "files"
  | "invites"
  | "notes"
  | "oauth_grants"
  | "personal_tokens"
  | "roles"
  | "sessions"
  | "user_oauth_redirects"
  | "users"
  | "views";

/**
 * An id no row of `table` has, nor `reserved`: one that is taken is made again. Run it in the
 * transaction that inserts the row, so no other write takes the id in between.
 */
export const freeId = (
  sql: SqlClient.SqlClient,
  table: Table,
  {
    owner,
    reserved = new Set(),
  }: {
    /** For a table whose ids are unique only within an account. */
    owner?: string;
    reserved?: ReadonlySet<string>;
  } = {},
) =>
  Effect.gen(function* () {
    const makeId = yield* MakeId;
    const within = owner === undefined ? sql.literal("") : sql`AND owner_id = ${owner}`;
    while (true) {
      const id = makeId();
      if (reserved.has(id)) continue;
      if (!(yield* sql`SELECT 1 FROM ${sql(table)} WHERE id = ${id} ${within}`).length) return id;
    }
  });
