// Personal access tokens: SHA-256 hashed static bearer tokens scoped to a user and bounded by
// their role's scopes and the token's own expiration.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import type { Scope } from "@/modules/access/domain/scopes";
import { newId } from "@/shared/domain/ids";
import { TokenNotFound } from "@/shared/storage/errors";
import { run } from "@/shared/storage/sql";

const TOUCH_AFTER = 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

export type PersonalTokenRow = {
  id: string;
  owner_id: string;
  name: string;
  scopes: Scope[];
  author: string | null;
  caller: string | null;
  allowed_clients: string[];
  expires_at: string | null;
  created_at: string;
  last_used_at: string | null;
};

type RawPersonalToken = Omit<PersonalTokenRow, "scopes" | "allowed_clients"> & {
  scopes: string;
  allowed_clients: string;
};

const COLUMNS =
  "id, owner_id, name, scopes, author, caller, allowed_clients, expires_at, created_at, last_used_at";

const decode = (row: RawPersonalToken): PersonalTokenRow => ({
  ...row,
  scopes: JSON.parse(row.scopes) as Scope[],
  allowed_clients: JSON.parse(row.allowed_clients) as string[],
});

export const makeTokens = (sql: SqlClient.SqlClient) => ({
  createToken: (input: {
    ownerId: string;
    name: string;
    tokenHash: string;
    scopes: readonly Scope[];
    author: string | null;
    caller: string | null;
    allowedClients: readonly string[];
    expiresAt: string | null;
  }) =>
    run(
      Effect.gen(function* () {
        const id = newId();
        const created_at = iso(yield* Clock.currentTimeMillis);
        const scopes = [...new Set(input.scopes)];
        const allowed_clients = [...new Set(input.allowedClients)];
        yield* sql`INSERT INTO personal_tokens ${sql.insert({
          id,
          owner_id: input.ownerId,
          name: input.name,
          token_hash: input.tokenHash,
          scopes: JSON.stringify(scopes),
          author: input.author,
          caller: input.caller,
          allowed_clients: JSON.stringify(allowed_clients),
          expires_at: input.expiresAt,
          created_at,
          last_used_at: null,
        })}`;
        return {
          id,
          owner_id: input.ownerId,
          name: input.name,
          scopes,
          author: input.author,
          caller: input.caller,
          allowed_clients,
          expires_at: input.expiresAt,
          created_at,
          last_used_at: null,
        } satisfies PersonalTokenRow;
      }),
    ),

  /** The live personal token matching `tokenHash`, touching `last_used_at` at most hourly. */
  usePersonalToken: (tokenHash: string) =>
    run(
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const [row] = yield* sql<RawPersonalToken>`
          SELECT ${sql.literal(COLUMNS)} FROM personal_tokens
          WHERE token_hash = ${tokenHash}
            AND (expires_at IS NULL OR expires_at > ${iso(now)})`;
        if (!row) return Option.none<PersonalTokenRow>();
        if (row.last_used_at === null || row.last_used_at <= iso(now - TOUCH_AFTER))
          yield* sql`UPDATE personal_tokens SET last_used_at = ${iso(now)} WHERE id = ${row.id}`;
        return Option.some(decode(row));
      }),
    ),

  tokensFor: (ownerId: string) =>
    run(
      Effect.map(
        sql<RawPersonalToken>`
          SELECT ${sql.literal(COLUMNS)} FROM personal_tokens
          WHERE owner_id = ${ownerId}
          ORDER BY created_at DESC, id`,
        (rows) => rows.map(decode),
      ),
    ),

  revokeTokenFor: (ownerId: string, id: string) =>
    run(
      Effect.gen(function* () {
        const removed =
          yield* sql`DELETE FROM personal_tokens WHERE id = ${id} AND owner_id = ${ownerId} RETURNING id`;
        if (removed.length === 0) return yield* new TokenNotFound();
        return undefined;
      }),
    ),
});
