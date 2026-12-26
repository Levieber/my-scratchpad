// Apps signed in with OAuth: the clients that registered, the one-use codes, the grants a person
// approved and the access and refresh tokens each holds. Every secret is stored as the hash the
// server computes, never as given. A credential has no trash: revoking removes it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";

import { normalizeAuthor } from "@/modules/access/domain/author";
import {
  type Attribution,
  type AuthMethod,
  REFRESH_TTL_S,
  type UserRedirect,
} from "@/modules/access/domain/oauth";
import type { TokenLimit } from "@/modules/access/domain/schemas";
import type { Scope } from "@/modules/access/domain/scopes";
import { newId } from "@/shared/domain/ids";
import { GrantNotFound, RedirectNotFound } from "@/shared/storage/errors";
import { freeId } from "@/shared/storage/free-id";
import { nowIso, run } from "@/shared/storage/sql";

import { hashForms, rawLimit, reachOf, storedHash } from "./limits";

// Every write moves the store's version, which every poll's ETag is made of, so a use is written
// down at most this often.
const TOUCH_AFTER = 60 * 60 * 1000;
// Clients that registered and were never approved are forgotten after this, so open registration
// can't fill the table; and no more than MAX_CLIENTS exist at once (the oldest unapproved goes).
const UNUSED_CLIENT_MS = 24 * 60 * 60 * 1000;
const MAX_CLIENTS = 500;

export type ClientRow = {
  id: string;
  name: string;
  redirect_uris: string[];
  auth_method: AuthMethod;
  secret_hash: string | null;
  created_at: string;
};

/** What the person approved: the scopes, which user owns it, and what its writes are recorded as. */
export type Approval = Attribution & {
  scopes: Scope[];
  /** Whether `author` is the person. */
  as_human: boolean;
  owner_id: string;
  limit: TokenLimit | null;
};

export type CodeRow = Approval & {
  client_id: string;
  redirect_uri: string;
  challenge: string;
};

export type AccessGrant = Approval & { id: string; name: string };

export type GrantRow = AccessGrant & { created_at: string; last_used_at: string };

type RawClient = Omit<ClientRow, "redirect_uris"> & { redirect_uris: string };
type RawApproval = {
  scopes: string;
  as_human: number;
  owner_id: string;
  author: string | null;
  caller: string | null;
  allowed_clients: string | null;
  limit: string | null;
};
type RawGrant = RawApproval & {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string;
};

/** What a refresh did: a new pair (for the grant's owner and scopes), no such token, or a token already used (the grant is gone). */
export type Rotation = { owner_id: string; scopes: Scope[] } | "unknown" | "reused";

const iso = (ms: number) => new Date(ms).toISOString();

/** `name` is the app's: what an approval from before attribution was stored is written as. */
const approvalOf = (row: RawApproval, name: string): Approval => ({
  ...reachOf(row),
  as_human: row.as_human === 1,
  owner_id: row.owner_id,
  author: row.author ?? (row.as_human === 1 ? "human" : normalizeAuthor(name)),
  caller: row.caller,
  allowed_clients: JSON.parse(row.allowed_clients ?? "[]") as string[],
});

const rawApproval = (approval: Approval): RawApproval => ({
  scopes: JSON.stringify(approval.scopes),
  as_human: approval.as_human ? 1 : 0,
  owner_id: approval.owner_id,
  author: approval.author,
  caller: approval.caller,
  allowed_clients: JSON.stringify(approval.allowed_clients),
  limit: rawLimit(approval.limit),
});

const GRANT_COLUMNS = `g.id, c.name, g.scopes, g.as_human, g.owner_id, g.author, g.caller, g.allowed_clients,
  g."limit", g.created_at, g.last_used_at`;

const grantOf = (row: RawGrant): GrantRow => ({
  id: row.id,
  name: row.name,
  ...approvalOf(row, row.name),
  created_at: row.created_at,
  last_used_at: row.last_used_at,
});

export const makeOAuth = (sql: SqlClient.SqlClient) => {
  const deleteGrant = (id: string) =>
    Effect.gen(function* () {
      yield* sql`DELETE FROM oauth_tokens WHERE grant_id = ${id}`;
      const removed = yield* sql`DELETE FROM oauth_grants WHERE id = ${id} RETURNING id`;
      return removed.length > 0;
    });

  const insertTokens = (
    grantId: string,
    access: { hash: string; ttlS: number },
    refresh: string,
    limited: boolean,
    now: number,
  ) =>
    Effect.gen(function* () {
      yield* sql`INSERT INTO oauth_tokens ${sql.insert({
        token_hash: storedHash(access.hash, limited),
        grant_id: grantId,
        kind: "access",
        expires_at: iso(now + access.ttlS * 1000),
        used_at: null,
      })}`;
      yield* sql`INSERT INTO oauth_tokens ${sql.insert({
        token_hash: storedHash(refresh, limited),
        grant_id: grantId,
        kind: "refresh",
        expires_at: iso(now + REFRESH_TTL_S * 1000),
        used_at: null,
      })}`;
    });

  return {
    /** Fails with `false` when too many clients are registered to take another. */
    registerClient: (client: {
      name: string;
      redirectUris: readonly string[];
      authMethod: AuthMethod;
      secretHash: string | null;
    }) =>
      run(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          yield* sql`DELETE FROM oauth_clients
            WHERE created_at <= ${iso(now - UNUSED_CLIENT_MS)}
              AND NOT EXISTS (SELECT 1 FROM oauth_grants WHERE client_id = oauth_clients.id)`;
          const counted = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM oauth_clients`;
          const over = (counted[0]?.n ?? 0) - (MAX_CLIENTS - 1);
          // Open registration must not be a way to lock the owner's apps out: the oldest client
          // nobody approved makes room. Only when every one is approved is there none.
          if (over > 0) {
            yield* sql`DELETE FROM oauth_clients WHERE id IN (
              SELECT id FROM oauth_clients
              WHERE NOT EXISTS (SELECT 1 FROM oauth_grants WHERE client_id = oauth_clients.id)
              ORDER BY created_at, id LIMIT ${over})`;
            const left = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM oauth_clients`;
            if ((left[0]?.n ?? 0) >= MAX_CLIENTS) return undefined;
          }
          const id = `pad_${newId()}${crypto.randomUUID().replaceAll("-", "")}`;
          yield* sql`INSERT INTO oauth_clients ${sql.insert({
            id,
            name: client.name,
            redirect_uris: JSON.stringify(client.redirectUris),
            auth_method: client.authMethod,
            secret_hash: client.secretHash,
            created_at: iso(now),
          })}`;
          return id;
        }).pipe(sql.withTransaction),
      ),

    oauthClient: (id: string) =>
      run(
        Effect.map(
          sql<RawClient>`SELECT id, name, redirect_uris, auth_method, secret_hash, created_at
            FROM oauth_clients WHERE id = ${id}`,
          ([row]) =>
            row
              ? Option.some<ClientRow>({ ...row, redirect_uris: JSON.parse(row.redirect_uris) })
              : Option.none<ClientRow>(),
        ),
      ),

    /** Also forgets the codes that expired, so they don't pile up. */
    createCode: (codeHash: string, code: CodeRow, ttlMs: number) =>
      run(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          yield* sql`DELETE FROM oauth_codes WHERE expires_at <= ${iso(now)}`;
          yield* sql`INSERT INTO oauth_codes ${sql.insert({
            code_hash: storedHash(codeHash, code.limit !== null),
            client_id: code.client_id,
            redirect_uri: code.redirect_uri,
            challenge: code.challenge,
            ...rawApproval(code),
            expires_at: iso(now + ttlMs),
          })}`;
        }).pipe(sql.withTransaction),
      ),

    /** The live code, spent: a code is good for one try, whatever happens next. */
    spendCode: (codeHash: string) =>
      run(
        Effect.gen(function* () {
          const [row] = yield* sql<
            RawApproval & {
              client_id: string;
              redirect_uri: string;
              challenge: string;
              expires_at: string;
            }
          >`DELETE FROM oauth_codes WHERE ${sql.in("code_hash", hashForms(codeHash))} RETURNING *`;
          if (!row || row.expires_at <= (yield* nowIso)) return Option.none<CodeRow>();
          const [client] = yield* sql<{ name: string }>`
            SELECT name FROM oauth_clients WHERE id = ${row.client_id}`;
          const approval = approvalOf(row, client?.name ?? "");
          // Its grant would be stored as one that never had the limit this code can't read.
          if (row.limit !== null && approval.limit === null) return Option.none<CodeRow>();
          return Option.some<CodeRow>({
            client_id: row.client_id,
            redirect_uri: row.redirect_uri,
            challenge: row.challenge,
            ...approval,
          });
        }).pipe(sql.withTransaction),
      ),

    /** A new grant for a client the person approved, with its first access and refresh token. */
    createGrant: (
      clientId: string,
      approval: Approval,
      access: { hash: string; ttlS: number },
      refreshHash: string,
    ) =>
      run(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const id = yield* freeId(sql, "oauth_grants");
          yield* sql`DELETE FROM oauth_tokens WHERE expires_at <= ${iso(now)}`;
          // A grant with no token left can never be used again: it is not an app still connected.
          yield* sql`DELETE FROM oauth_grants
            WHERE NOT EXISTS (SELECT 1 FROM oauth_tokens WHERE grant_id = oauth_grants.id)`;
          yield* sql`INSERT INTO oauth_grants ${sql.insert({
            id,
            client_id: clientId,
            ...rawApproval(approval),
            created_at: iso(now),
            last_used_at: iso(now),
          })}`;
          yield* insertTokens(id, access, refreshHash, approval.limit !== null, now);
          return id;
        }).pipe(sql.withTransaction),
      ),

    /**
     * Trades a refresh token of this client for a new pair. A refresh token that was already
     * traded is being replayed, so whoever holds the grant's tokens is no longer to be trusted:
     * the grant ends.
     */
    rotateRefresh: (
      clientId: string,
      refreshHash: string,
      access: { hash: string; ttlS: number },
      newRefreshHash: string,
    ): Effect.Effect<Rotation> =>
      run(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const [token] = yield* sql<{
            token_hash: string;
            grant_id: string;
            expires_at: string;
            used_at: string | null;
            owner_id: string;
            scopes: string;
            limit: string | null;
          }>`
            SELECT t.token_hash, t.grant_id, t.expires_at, t.used_at, g.owner_id, g.scopes, g."limit"
            FROM oauth_tokens t
            JOIN oauth_grants g ON g.id = t.grant_id
            WHERE ${sql.in("t.token_hash", hashForms(refreshHash))} AND t.kind = 'refresh' AND g.client_id = ${clientId}`;
          if (!token || token.expires_at <= iso(now)) return "unknown" as const;
          if (token.used_at !== null) {
            yield* deleteGrant(token.grant_id);
            return "reused" as const;
          }
          yield* sql`UPDATE oauth_tokens SET used_at = ${iso(now)} WHERE token_hash = ${token.token_hash}`;
          yield* sql`DELETE FROM oauth_tokens WHERE grant_id = ${token.grant_id} AND kind = 'access'`;
          yield* sql`DELETE FROM oauth_tokens WHERE grant_id = ${token.grant_id}
            AND kind = 'refresh' AND expires_at <= ${iso(now)}`;
          // By what is stored, not what can be read of it: an unknown limit is still one.
          yield* insertTokens(token.grant_id, access, newRefreshHash, token.limit !== null, now);
          return { owner_id: token.owner_id, scopes: reachOf(token).scopes };
        }).pipe(sql.withTransaction),
      ),

    /** The grant a live access token belongs to, counted as used. */
    useAccessToken: (tokenHash: string) =>
      run(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const [row] = yield* sql<RawGrant>`
            SELECT ${sql.literal(GRANT_COLUMNS)} FROM oauth_tokens t
            JOIN oauth_grants g ON g.id = t.grant_id
            JOIN oauth_clients c ON c.id = g.client_id
            WHERE ${sql.in("t.token_hash", hashForms(tokenHash))} AND t.kind = 'access' AND t.expires_at > ${iso(now)}`;
          if (!row) return Option.none<AccessGrant>();
          if (row.last_used_at <= iso(now - TOUCH_AFTER))
            yield* sql`UPDATE oauth_grants SET last_used_at = ${iso(now)} WHERE id = ${row.id}`;
          return Option.some<AccessGrant>({
            id: row.id,
            name: row.name,
            ...approvalOf(row, row.name),
          });
        }),
      ),

    /** Every connected app of `ownerId`, the last used first. */
    grantsFor: (ownerId: string) =>
      run(
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          Effect.map(
            sql<RawGrant>`SELECT ${sql.literal(GRANT_COLUMNS)}
              FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id
              WHERE g.owner_id = ${ownerId}
                AND EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.grant_id = g.id
                            AND t.kind = 'refresh' AND t.used_at IS NULL
                            AND t.expires_at > ${iso(now)})
              ORDER BY g.last_used_at DESC, g.id`,
            (rows) => rows.map(grantOf),
          ),
        ),
      ),

    revokeGrantFor: (ownerId: string, id: string) =>
      run(
        Effect.gen(function* () {
          const own =
            yield* sql`SELECT 1 FROM oauth_grants WHERE id = ${id} AND owner_id = ${ownerId}`;
          if (!own.length) return yield* new GrantNotFound();
          return (yield* deleteGrant(id)) ? undefined : yield* new GrantNotFound();
        }).pipe(sql.withTransaction),
      ),

    /** RFC 7009: ends the grant a token of this client belongs to; succeeds for any other token. */
    revokeByToken: (clientId: string, tokenHash: string) =>
      run(
        Effect.gen(function* () {
          const [row] = yield* sql<{ grant_id: string }>`
            SELECT t.grant_id FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id
            WHERE ${sql.in("t.token_hash", hashForms(tokenHash))} AND g.client_id = ${clientId}`;
          if (row) yield* deleteGrant(row.grant_id);
        }).pipe(sql.withTransaction),
      ),

    /** Redirect URIs this user explicitly trusts, oldest first. */
    redirectsFor: (ownerId: string) =>
      run(
        sql<UserRedirect>`SELECT id, redirect_uri, created_at
          FROM user_oauth_redirects
          WHERE owner_id = ${ownerId}
          ORDER BY created_at ASC, id`,
      ),

    /** Adds a redirect URI to this user's trusted list, returning the existing row if already saved. */
    addRedirectFor: (ownerId: string, redirectUri: string) =>
      run(
        Effect.gen(function* () {
          const [existing] = yield* sql<UserRedirect>`SELECT id, redirect_uri, created_at
            FROM user_oauth_redirects
            WHERE owner_id = ${ownerId} AND redirect_uri = ${redirectUri}`;
          if (existing) return { created: false, redirect: existing };
          const redirect: UserRedirect = {
            id: yield* freeId(sql, "user_oauth_redirects"),
            redirect_uri: redirectUri,
            created_at: yield* nowIso,
          };
          yield* sql`INSERT INTO user_oauth_redirects ${sql.insert({
            id: redirect.id,
            owner_id: ownerId,
            redirect_uri: redirect.redirect_uri,
            created_at: redirect.created_at,
          })}`;
          return { created: true, redirect };
        }).pipe(sql.withTransaction),
      ),

    removeRedirectFor: (ownerId: string, id: string) =>
      run(
        Effect.gen(function* () {
          const removed = yield* sql`DELETE FROM user_oauth_redirects
            WHERE id = ${id} AND owner_id = ${ownerId}
            RETURNING id`;
          if (!removed.length) return yield* new RedirectNotFound();
          return undefined;
        }).pipe(sql.withTransaction),
      ),
  };
};
