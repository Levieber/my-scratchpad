// User directory, roles, and single-use expiring invite links with rank checks.
import * as ByteSize from "effect/ByteSize";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Option from "effect/Option";
import type * as Redacted from "effect/Redacted";

import { type Store, UserStore } from "@/server/storage/store";
import { isObject } from "@/shared/layouts";
import { outranks } from "@/shared/scopes";
import { type CreatedInvite, INVITE_DAYS, type InvitePreview } from "@/shared/users";

import {
  clientKey,
  createRateLimiter,
  hashOpaqueToken,
  hashPassword,
  mintOpaqueToken,
} from "./auth";
import { json, noContent, readJson, refuse, routeId } from "./http";
import type { resourceWith } from "./resource";
import { hashSession, mintSession, ownOrigin, withSessionCookie } from "./session";
import { readCredentials } from "./sessions";

const NO_STORE = { "cache-control": "no-store" };
const MAX_AUTH_BODY = ByteSize.kibibytes(16);
const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const userRoutes = (
  resource: ReturnType<typeof resourceWith>,
  store: Store["Service"],
  token: Redacted.Redacted | undefined,
  publicUrl: string | undefined,
) => {
  const request = HttpServerRequest.HttpServerRequest;
  const limitAcceptByIp = createRateLimiter({ max: 15, windowMs: FIFTEEN_MINUTES });

  const actorRole = Effect.gen(function* () {
    const userStore = yield* UserStore;
    const role = yield* store.roleOf(userStore.userId);
    if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
    return { userId: userStore.userId, role: role.value };
  });

  const inviteUrl = (req: HttpServerRequest.HttpServerRequest, inviteToken: string) =>
    new URL(`/invite/${inviteToken}`, publicUrl ?? new URL(req.originalUrl).origin).toString();

  return [
    resource("/api/users", "users:read:all", {
      GET: Effect.map(store.listUsers, (users) => json(users, 200, NO_STORE)),
    }),

    resource("/api/roles", "invites:manage:all", {
      GET: Effect.map(store.roles, (roles) =>
        json(
          roles.map(({ id, name, position, scopes }) => ({ id, name, position, scopes })),
          200,
          NO_STORE,
        ),
      ),
    }),

    resource("/api/invites", "invites:manage:all", {
      GET: Effect.map(store.listInvites, (invites) => json(invites, 200, NO_STORE)),
      POST: Effect.gen(function* () {
        const req = yield* request;
        const { userId, role: inviterRole } = yield* actorRole;
        const body = yield* readJson(req).pipe(
          Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_AUTH_BODY),
        );
        const roleId = isObject(body) ? body["role_id"] : undefined;
        if (typeof roleId !== "string" || !roleId)
          return yield* refuse("invalidBody", 400, "role_id must be a string");
        const target = yield* store.getRole(roleId);
        if (Option.isNone(target)) return yield* refuse("invalidBody", 400, "Unknown role_id");
        if (!outranks(inviterRole.position, target.value.position))
          return yield* refuse(
            "forbidden",
            403,
            "Cannot invite a user to a role equal to or above your own",
          );
        const rawToken = mintOpaqueToken();
        const expiresAt = new Date(
          (yield* Clock.currentTimeMillis) + INVITE_DAYS * 24 * 60 * 60 * 1000,
        ).toISOString();
        const created = yield* store.createInvite({
          tokenHash: hashOpaqueToken(rawToken),
          roleId: target.value.id,
          createdBy: userId,
          expiresAt,
        });
        const response: CreatedInvite = {
          ...created,
          token: rawToken,
          url: inviteUrl(req, rawToken),
        };
        return json(response, 201, { ...NO_STORE, location: `/api/invites/${created.id}` });
      }),
    }),

    resource("/api/invites/:id", "invites:manage:all", {
      DELETE: Effect.gen(function* () {
        const { role: inviterRole } = yield* actorRole;
        const id = yield* routeId;
        const found = yield* store.getInvite(id);
        if (Option.isNone(found)) return yield* refuse("inviteNotFound", 404);
        if (!outranks(inviterRole.position, found.value.role_position))
          return yield* refuse(
            "forbidden",
            403,
            "Cannot revoke an invite for a role equal to or above your own",
          );
        yield* store.revokeInvite(id);
        return noContent;
      }),
    }),

    // Public preview & accept: the invite token is a secret, so never log it.
    resource(
      "/api/invites/:token/accept",
      "invites:accept:public",
      {
        POST: Effect.gen(function* () {
          const req = yield* request;
          if (req.headers["origin"] !== undefined && !ownOrigin(req, publicUrl))
            return yield* refuse("forbidden", 403);
          const retryAfter = limitAcceptByIp.hit(clientKey(req));
          if (retryAfter !== undefined)
            return yield* refuse("tooManyRequests", 429, undefined, {
              "retry-after": String(retryAfter),
            });
          const { token: rawToken = "" } = yield* HttpRouter.params;
          const body = yield* readJson(req).pipe(
            Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_AUTH_BODY),
          );
          const creds = readCredentials(body);
          if (!creds.ok) return yield* refuse("invalidBody", 400, creds.message);
          const passwordHash = yield* Effect.promise(() => hashPassword(creds.password));
          const created = yield* store.acceptInvite(hashOpaqueToken(rawToken), {
            username: creds.username,
            name: creds.name ?? creds.username,
            passwordHash,
          });
          const role = yield* store.roleOf(created.id);
          const response = json(
            { ...created, scopes: Option.isSome(role) ? role.value.scopes : [] },
            201,
            { ...NO_STORE, location: "/api/session" },
          );
          if (!token) return response;
          const sessionValue = mintSession();
          yield* store.createSession(
            hashSession(sessionValue, token),
            (req.headers["user-agent"] ?? "").slice(0, 300),
            created.id,
          );
          return withSessionCookie(response, req, sessionValue, publicUrl);
        }),
      },
      { redactedParams: ["token"] },
    ),

    resource(
      "/api/invites/preview/:token",
      "invites:read:public",
      {
        GET: Effect.gen(function* () {
          const { token: rawToken = "" } = yield* HttpRouter.params;
          const found = yield* store.findInviteByHash(hashOpaqueToken(rawToken));
          if (Option.isNone(found)) return yield* refuse("inviteNotFound", 404);
          const preview: InvitePreview = {
            role_name: found.value.role_name,
            expires_at: found.value.expires_at,
            status: found.value.status,
          };
          return json(preview, 200, NO_STORE);
        }),
      },
      { redactedParams: ["token"] },
    ),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
