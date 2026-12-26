// Personal access tokens: create, list, and revoke static bearer tokens scoped to the calling
// user's role (and capped by the calling token's own scopes and expiration).
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as HttpRouter from "effect/http/HttpRouter";
import * as Option from "effect/Option";

import { answered, asked, noContent, refuse, routeId } from "@/app/server/http";
import { CurrentCredential, type resourceWith } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import { normalizeAuthor, normalizeName } from "@/modules/access/domain/author";
import { limitRefusal } from "@/modules/access/domain/limit";
import { TokenId, type TokenSummary } from "@/modules/access/domain/schemas";
import { intersectScopes, type Scope } from "@/modules/access/domain/scopes";
import { expiryIso, tokenRefusal } from "@/modules/access/domain/tokens";
import type { PersonalTokenRow } from "@/modules/access/storage/tokens";

import { hashOpaqueToken, mintOpaqueToken } from "./auth";
import { createToken, listTokens } from "./operations";

const summarize = (stored: PersonalTokenRow, roleScopes: readonly Scope[]): TokenSummary => {
  const { owner_id: _, allowed_clients, ...row } = stored;
  return {
    ...row,
    scopes: intersectScopes(row.scopes, roleScopes),
    client: allowed_clients[0] ?? null,
  };
};

export const tokenRoutes = (resource: ReturnType<typeof resourceWith>, store: Store["Service"]) => {
  const heldScopes = Effect.gen(function* () {
    const role = yield* store.roleOf((yield* UserStore).userId);
    return Option.isSome(role) ? role.value.scopes : yield* refuse("unauthorized", 401);
  });

  const newToken = asked(createToken);

  return [
    resource("/api/tokens", "tokens:manage:self", {
      GET: Effect.gen(function* () {
        const held = yield* heldScopes;
        const rows = yield* (yield* UserStore).tokens;
        return answered(
          listTokens,
          rows.map((row) => summarize(row, held)),
        );
      }),
      POST: Effect.gen(function* () {
        const credential = yield* CurrentCredential;
        const held = yield* heldScopes;
        const { name, scopes, expires_in, author, client, caller, limit } = yield* newToken;
        const beyond = limit && limitRefusal(scopes);
        if (beyond) return yield* refuse("invalidBody", 400, beyond);
        const expires_at = expiryIso(expires_in, yield* Clock.currentTimeMillis);
        const maker = {
          scopes:
            credential.scopes === "all" ? held : intersectScopes([...credential.scopes], held),
          expiresAt: credential.expiresAt ?? null,
        };
        const refusal = tokenRefusal({ scopes, expiresAt: expires_at }, maker);
        if (refusal) return yield* refuse("forbidden", 403, refusal);

        const token = `padpat_${mintOpaqueToken()}`;
        const boundClient = normalizeName(client ?? undefined);
        const created = yield* store.createToken({
          owner_id: (yield* UserStore).userId,
          name,
          token_hash: hashOpaqueToken(token),
          scopes,
          author: author === "human" ? "human" : normalizeAuthor(name),
          caller: normalizeName(caller ?? undefined),
          allowed_clients: boundClient ? [boundClient] : [],
          expires_at,
          limit: limit ?? null,
        });
        return answered(
          createToken,
          { ...summarize(created, held), token },
          { location: `/api/tokens/${created.id}` },
        );
      }),
    }),

    resource("/api/tokens/:id", "tokens:manage:self", {
      DELETE: Effect.gen(function* () {
        yield* (yield* UserStore).revokeToken(TokenId.make(yield* routeId));
        return noContent;
      }),
    }),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
