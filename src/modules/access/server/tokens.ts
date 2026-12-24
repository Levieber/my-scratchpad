// Personal access tokens: create, list, and revoke static bearer tokens scoped to the calling
// user's role (and capped by the calling token's own scopes and expiration).
import * as ByteSize from "effect/ByteSize";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Option from "effect/Option";

import { json, noContent, readJson, refuse, routeId } from "@/app/server/http";
import { CurrentCredential, type resourceWith } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import { normalizeAuthor, normalizeName } from "@/modules/access/domain/author";
import { intersectScopes, SCOPES, type Scope } from "@/modules/access/domain/scopes";
import {
  type CreatedToken,
  expiryIso,
  isTokenExpiry,
  type TokenSummary,
} from "@/modules/access/domain/tokens";
import type { PersonalTokenRow } from "@/modules/access/storage/tokens";
import { isObject } from "@/modules/views/domain/layouts";
import { ruled } from "@/shared/domain/rules";

import { hashOpaqueToken, mintOpaqueToken } from "./auth";

const NO_STORE = { "cache-control": "no-store" };
const MAX_TOKEN_BODY = ByteSize.kibibytes(16);

const VALID_SCOPES = new Set<string>(SCOPES.filter((s) => !s.endsWith(":public")));

const summarize = (row: PersonalTokenRow, roleScopes: readonly Scope[]): TokenSummary => ({
  id: row.id,
  name: row.name,
  scopes: intersectScopes(row.scopes, roleScopes),
  author: row.author,
  client: row.allowed_clients[0] ?? null,
  caller: row.caller,
  expires_at: row.expires_at,
  created_at: row.created_at,
  last_used_at: row.last_used_at,
});

export const tokenRoutes = (resource: ReturnType<typeof resourceWith>, store: Store["Service"]) => {
  const request = HttpServerRequest.HttpServerRequest;

  return [
    resource("/api/tokens", "tokens:manage:self", {
      GET: Effect.gen(function* () {
        const userStore = yield* UserStore;
        const role = yield* store.roleOf(userStore.userId);
        if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
        const rows = yield* userStore.tokens;
        return json(
          rows.map((row) => summarize(row, role.value.scopes)),
          200,
          NO_STORE,
        );
      }),
      POST: Effect.gen(function* () {
        const req = yield* request;
        const userStore = yield* UserStore;
        const credential = yield* CurrentCredential;
        const role = yield* store.roleOf(userStore.userId);
        if (Option.isNone(role)) return yield* refuse("unauthorized", 401);

        const body = yield* readJson(req).pipe(
          Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_TOKEN_BODY),
        );
        if (!isObject(body)) return yield* refuse("invalidBody", 400, ruled("notObject", "body"));

        const rawName = typeof body["name"] === "string" ? body["name"].trim().slice(0, 80) : "";
        if (!rawName) return yield* refuse("invalidBody", 400, ruled("emptyText", "name"));

        const rawScopes = body["scopes"];
        if (
          !Array.isArray(rawScopes) ||
          rawScopes.length === 0 ||
          !rawScopes.every((s): s is Scope => typeof s === "string" && VALID_SCOPES.has(s))
        )
          return yield* refuse("invalidBody", 400, ruled("tokenScopes"));
        const askedScopes = [...new Set(rawScopes)];

        const allowedScopes =
          credential.scopes === "all"
            ? role.value.scopes
            : intersectScopes([...credential.scopes], role.value.scopes);
        const allowedSet = new Set(allowedScopes);
        const missing = askedScopes.find((s) => !allowedSet.has(s));
        if (missing) return yield* refuse("forbidden", 403, ruled("tokenScopeNotHeld", missing));

        const expiry = body["expires_in"] ?? "30d";
        if (!isTokenExpiry(expiry)) return yield* refuse("invalidBody", 400, ruled("tokenExpiry"));
        const now = yield* Clock.currentTimeMillis;
        const expiresAt = expiryIso(expiry, now);
        if (credential.expiresAt !== undefined && credential.expiresAt !== null) {
          if (expiresAt === null || expiresAt > credential.expiresAt)
            return yield* refuse("forbidden", 403, ruled("tokenOutlives"));
        }

        const authorMode = body["author"] ?? "token";
        if (authorMode !== "human" && authorMode !== "token")
          return yield* refuse("invalidBody", 400, ruled("tokenAuthor"));
        const author = authorMode === "human" ? "human" : normalizeAuthor(rawName);

        const rawClient = body["client"];
        const rawCaller = body["caller"];
        const client = typeof rawClient === "string" ? normalizeName(rawClient) : null;
        const caller = typeof rawCaller === "string" ? normalizeName(rawCaller) : null;

        const secret = `padpat_${mintOpaqueToken()}`;
        const created = yield* store.createToken({
          ownerId: userStore.userId,
          name: rawName,
          tokenHash: hashOpaqueToken(secret),
          scopes: askedScopes,
          author,
          caller,
          allowedClients: client ? [client] : [],
          expiresAt,
        });
        const response: CreatedToken = { ...summarize(created, role.value.scopes), token: secret };
        return json(response, 201, { ...NO_STORE, location: `/api/tokens/${created.id}` });
      }),
    }),

    resource("/api/tokens/:id", "tokens:manage:self", {
      DELETE: Effect.gen(function* () {
        const userStore = yield* UserStore;
        yield* userStore.revokeToken(yield* routeId);
        return noContent;
      }),
    }),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
