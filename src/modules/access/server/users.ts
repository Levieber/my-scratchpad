// User directory, roles, and single-use expiring invite links with rank checks.
import * as ByteSize from "effect/ByteSize";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Option from "effect/Option";

import {
  json,
  linkSecret,
  noContent,
  readDocsLang,
  readJson,
  refuse,
  routeId,
  searchParams,
} from "@/app/server/http";
import type { resourceWith } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import { outranks } from "@/modules/access/domain/scopes";
import { type CreatedInvite, INVITE_DAYS, type InvitePreview } from "@/modules/access/domain/users";
import { starterNotes } from "@/modules/docs/server/starter/notes";
import { isObject } from "@/modules/views/domain/layouts";
import { invitePath } from "@/shared/domain/pages";
import { ruled } from "@/shared/domain/rules";

import { clientKey, hashOpaqueToken, hashPassword, mintOpaqueToken } from "./auth";
import { mintSession, withSessionCookie } from "./session";
import { readCredentials } from "./sessions";

const NO_STORE = { "cache-control": "no-store" };
const MAX_AUTH_BODY = ByteSize.kibibytes(16);
const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const userRoutes = (
  resource: ReturnType<typeof resourceWith>,
  store: Store["Service"],
  auth: boolean,
  publicUrl: string | undefined,
  trustCfProxy = false,
) => {
  const request = HttpServerRequest.HttpServerRequest;

  const actorRole = Effect.gen(function* () {
    const userStore = yield* UserStore;
    const role = yield* store.roleOf(userStore.userId);
    if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
    return { userId: userStore.userId, role: role.value };
  });

  const inviteUrl = (req: HttpServerRequest.HttpServerRequest, inviteToken: string) =>
    new URL(invitePath(inviteToken), publicUrl ?? new URL(req.originalUrl).origin).toString();

  /** Makes the invited person's account and signs them in. */
  const accept = (rawToken: string) =>
    Effect.gen(function* () {
      const req = yield* request;
      const retryAfter = yield* store.rateLimitHit(
        [{ key: `invite:ip:${clientKey(req, trustCfProxy)}`, max: 15 }],
        FIFTEEN_MINUTES,
      );
      if (retryAfter !== undefined)
        return yield* refuse("tooManyRequests", 429, undefined, {
          "retry-after": String(retryAfter),
        });
      const body = yield* readJson(req).pipe(
        Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_AUTH_BODY),
      );
      const creds = readCredentials(body);
      if (!creds.ok) return yield* refuse("invalidBody", 400, creds);
      const starter = starterNotes(yield* readDocsLang(searchParams(req)));
      const passwordHash = yield* Effect.promise(() => hashPassword(creds.password));
      const created = yield* store.acceptInvite(
        hashOpaqueToken(rawToken),
        { username: creds.username, name: creds.name ?? creds.username, passwordHash },
        starter,
      );
      const role = yield* store.roleOf(created.id);
      const response = json(
        { ...created, scopes: Option.isSome(role) ? role.value.scopes : [] },
        201,
        { ...NO_STORE, location: "/api/session" },
      );
      if (!auth) return response;
      const sessionValue = mintSession();
      yield* store.createSession(
        hashOpaqueToken(sessionValue),
        (req.headers["user-agent"] ?? "").slice(0, 300),
        created.id,
        passwordHash,
      );
      return withSessionCookie(
        response,
        req,
        { value: sessionValue, owner: created.id },
        publicUrl,
      );
    });

  const preview = (rawToken: string) =>
    Effect.gen(function* () {
      const found = yield* store.findInviteByHash(hashOpaqueToken(rawToken));
      if (Option.isNone(found)) return yield* refuse("inviteNotFound", 404);
      const shown: InvitePreview = {
        role_name: found.value.role_name,
        expires_at: found.value.expires_at,
        status: found.value.status,
      };
      return json(shown, 200, NO_STORE);
    });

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
          return yield* refuse("invalidBody", 400, ruled("notText", "role_id"));
        const target = yield* store.getRole(roleId);
        if (Option.isNone(target)) return yield* refuse("invalidBody", 400, ruled("roleUnknown"));
        if (!outranks(inviterRole.position, target.value.position))
          return yield* refuse("forbidden", 403, ruled("roleOfInvited"));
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
          return yield* refuse("forbidden", 403, ruled("roleOfInvite"));
        yield* store.revokeInvite(id);
        return noContent;
      }),
    }),

    // Public preview & accept, with the invite's secret in a header.
    resource("/api/invites/accept", "invites:accept:public", {
      POST: Effect.flatMap(linkSecret, accept),
    }),

    resource("/api/invites/preview", "invites:read:public", {
      GET: Effect.flatMap(linkSecret, preview),
    }),

    // The same with it in the address, for clients that send it there: never logged.
    resource(
      "/api/invites/:token/accept",
      "invites:accept:public",
      { POST: Effect.flatMap(HttpRouter.params, ({ token = "" }) => accept(token)) },
      { redactedParams: ["token"] },
    ),

    resource(
      "/api/invites/preview/:token",
      "invites:read:public",
      { GET: Effect.flatMap(HttpRouter.params, ({ token = "" }) => preview(token)) },
      { redactedParams: ["token"] },
    ),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
