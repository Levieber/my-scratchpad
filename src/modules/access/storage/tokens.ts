// Personal access tokens: SHA-256 hashed static bearer tokens scoped to a user and bounded by
// their role's scopes and the token's own expiration.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import { TokenId, type TokenSummary } from "@/modules/access/domain/schemas";
import type { Scope } from "@/modules/access/domain/scopes";
import { TokenNotFound } from "@/shared/storage/errors";
import { freeId } from "@/shared/storage/free-id";
import { run } from "@/shared/storage/sql";

import { hashForms, rawLimit, reachOf, storedHash } from "./limits";

const TOUCH_AFTER = 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

/** A token as it is stored: `client` is a list there, as a connected app's is. */
export type PersonalTokenRow = Omit<TokenSummary, "client"> & {
  owner_id: string;
  allowed_clients: string[];
};

type RawPersonalToken = Omit<PersonalTokenRow, "scopes" | "allowed_clients" | "limit"> & {
  scopes: string;
  allowed_clients: string;
  limit: string | null;
};

const COLUMNS =
  'id, owner_id, name, scopes, author, caller, allowed_clients, expires_at, created_at, last_used_at, "limit"';

const decode = (row: RawPersonalToken): PersonalTokenRow => ({
  ...row,
  ...reachOf(row),
  allowed_clients: JSON.parse(row.allowed_clients) as string[],
});

export const makeTokens = (sql: SqlClient.SqlClient) => ({
  createToken: ({
    token_hash,
    ...input
  }: Omit<PersonalTokenRow, "id" | "scopes" | "created_at" | "last_used_at"> & {
    token_hash: string;
    scopes: readonly Scope[];
  }) =>
    run(
      Effect.gen(function* () {
        const row: PersonalTokenRow = {
          ...input,
          id: TokenId.make(yield* freeId(sql, "personal_tokens")),
          scopes: [...new Set(input.scopes)],
          created_at: iso(yield* Clock.currentTimeMillis),
          last_used_at: null,
        };
        yield* sql`INSERT INTO personal_tokens ${sql.insert({
          ...row,
          token_hash: storedHash(token_hash, row.limit !== null),
          limit: rawLimit(row.limit),
          scopes: JSON.stringify(row.scopes),
          allowed_clients: JSON.stringify(row.allowed_clients),
        })}`;
        return row;
      }).pipe(sql.withTransaction),
    ),

  /** The live personal token matching `tokenHash`, touching `last_used_at` at most hourly. */
  usePersonalToken: (tokenHash: string) =>
    run(
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const [row] = yield* sql<RawPersonalToken>`
          SELECT ${sql.literal(COLUMNS)} FROM personal_tokens
          WHERE ${sql.in("token_hash", hashForms(tokenHash))}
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

  revokeTokenFor: (ownerId: string, id: TokenId) =>
    run(
      Effect.gen(function* () {
        const removed =
          yield* sql`DELETE FROM personal_tokens WHERE id = ${id} AND owner_id = ${ownerId} RETURNING id`;
        if (removed.length === 0) return yield* new TokenNotFound();
        return undefined;
      }),
    ),
});
