// How a path becomes a route: one handler per method, the access check, and the translation of
// every refusal and store failure into an error response.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import type * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";

import { WritingFrom } from "@/server/storage/origin";
import { type Store, UserStore } from "@/server/storage/store";
import { DEFAULT_OWNER_ID } from "@/server/storage/users";
import { normalizeModel, normalizeName, type Origin } from "@/shared/author";
import { clientOf } from "@/shared/oauth";
import { intersectScopes, PUBLIC_SCOPES, type Scope } from "@/shared/scopes";

import { hashOpaqueToken } from "./auth";
import { authorOf, errorJson, type Failure, refuse } from "./http";
import { redactPath } from "./observability";
import { ownOrigin, sessionCookie, withSessionCookie } from "./session";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

type Method = (typeof METHODS)[number];

/** A route's handler: it reads the request, its route params, and (when authenticated) `UserStore`. */
export type Handler = Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  Failure,
  HttpServerRequest.HttpServerRequest | HttpRouter.RouteContext | UserStore | CurrentCredential
>;

/**
 * Who a request is, once its credentials are checked: what it may do, which user's data it reaches,
 * and who its writes are by and where from. A credential tied to a person, app, or bound token says
 * so itself, whatever the request's `X-Pad-*` headers claim. The model is the exception: it names
 * nobody, and no sign-in knows it.
 */
export type Credential = {
  /** `all` is every scope there is, now and later (used only in unauthenticated loopback test mode). */
  scopes: ReadonlySet<Scope> | "all";
  /** The user whose data this request reaches. None for anonymous public requests. */
  userId?: string;
  /** None for a request with no credential, which writes nothing. */
  writes?: Origin & { author: string };
  /** Expiry of the presenting bearer token, if bounded (used to cap tokens minted by a PAT). */
  expiresAt?: string | null;
};

/** The authenticated credential for the current request. */
export class CurrentCredential extends Context.Service<CurrentCredential, Credential>()(
  "pad/CurrentCredential",
) {}

/** The scope a credential lacks to do what a route needs, if any. Matched exactly. */
export const missingScope = (credential: Credential, needed: Scope) =>
  credential.scopes === "all" || credential.scopes.has(needed) ? undefined : needed;

/** The scope a route needs: one for the whole path, or one per method. */
export type Needs = Scope | Partial<Record<Method, Scope>>;

/** Who a request is when it presents no credential: it holds the `:public` scopes only. */
export const ANONYMOUS: Credential = { scopes: PUBLIC_SCOPES };

const scopeOf = (needs: Needs, method: Method): Scope | undefined =>
  typeof needs === "string" ? needs : needs[method];

/** The API description with each operation's scope as `x-pad-scope`, from what the routes declared. */
export const withScopes = (description: object, declared: ReadonlyMap<string, Needs>) => {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [path, operations] of Object.entries(
    (description as { paths: Record<string, Record<string, unknown>> }).paths,
  )) {
    const needs = declared.get(path.replace(/\{(\w+)\}/g, ":$1"));
    paths[path] = Object.fromEntries(
      Object.entries(operations).map(([method, operation]) => {
        const scope = needs && scopeOf(needs, method.toUpperCase() as Method);
        return [method, scope ? { ...(operation as object), "x-pad-scope": scope } : operation];
      }),
    );
  }
  return { ...description, paths };
};

const named = (req: HttpServerRequest.HttpServerRequest, header: string) =>
  normalizeName(req.headers[header]);

/** The model that wrote, which only the program running it can say: under its credential or not. */
const modelOf = (req: HttpServerRequest.HttpServerRequest) =>
  normalizeModel(req.headers["x-pad-model"]);

/** Who and where from, as the request itself says: for the server's own token, tied to nobody. */
const claimed = (req: HttpServerRequest.HttpServerRequest) => ({
  author: authorOf(req),
  client: named(req, "x-pad-client"),
  caller: named(req, "x-pad-caller"),
  model: modelOf(req),
});

// Runs the handler for a credential that holds the scope, bound to its user's store, its writes by
// and from whom it says.
export const runAs = (
  credential: Credential,
  needed: Scope,
  handler: Handler,
  req: HttpServerRequest.HttpServerRequest,
  store?: Store["Service"],
) => {
  const lacks = missingScope(credential, needed);
  if (lacks)
    return Effect.fail(refuse("forbidden", 403, `This credential lacks the scope ${lacks}`));
  const scoped = (
    store && credential.userId !== undefined
      ? Effect.provideService(handler, UserStore, store.forUser(credential.userId))
      : handler
  ).pipe(Effect.provideService(CurrentCredential, credential));
  if (!credential.writes) return scoped;
  const { author, ...origin } = credential.writes;
  return scoped.pipe(
    Effect.provideService(WritingFrom, origin),
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      req.modify({ headers: Headers.set(req.headers, "x-pad-author", author) }),
    ),
  );
};

/**
 * `resource` for a server: with `token`, every resource but those opened with `auth: false` needs
 * it as a bearer token, or a signed-in browser's session cookie, and that credential must hold the
 * scope the route declares (401 for no credential, 403 naming the scope it lacks).
 */
export const resourceWith = (
  auth: boolean,
  store: Store["Service"],
  publicUrl?: string,
  /** Filled with the scope each route declares, for the API description. */
  declared?: Map<string, Needs>,
) => {
  // A cookie goes along with whatever makes the browser send a request, so a write with one must
  // come from this server's own pages; a bearer token is only ever added on purpose.
  const signedIn = (handler: Handler, req: HttpServerRequest.HttpServerRequest, needed: Scope) =>
    Effect.gen(function* () {
      const value = sessionCookie(req);
      if (!auth || !value) return yield* refuse("unauthorized", 401);
      const session = yield* store.useSession(hashOpaqueToken(value));
      if (Option.isNone(session)) return yield* refuse("unauthorized", 401);
      if (req.method !== "GET" && req.method !== "HEAD" && !ownOrigin(req, publicUrl))
        return yield* refuse("forbidden", 403);
      const role = yield* store.roleOf(session.value.owner_id);
      if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
      // Whoever is signed in is the person, in the PWA, whatever the request names.
      const writes = { author: "human", client: "pwa", caller: null, model: null };
      const response = yield* runAs(
        { scopes: new Set(role.value.scopes), userId: session.value.owner_id, writes },
        needed,
        handler,
        req,
        store,
      );
      // Its expiry moved, and the cookie's moves with it.
      return session.value.touched ? withSessionCookie(response, req, value, publicUrl) : response;
    });

  // A bearer token is either an OAuth access token or a personal access token. Both are SHA-256
  // hashed and intersected with the owning user's current role scopes at request time.
  const approved = (
    handler: Handler,
    req: HttpServerRequest.HttpServerRequest,
    needed: Scope,
    bearer: string,
  ) =>
    Effect.gen(function* () {
      if (!auth) return yield* refuse("unauthorized", 401);
      const hashed = hashOpaqueToken(bearer);
      const grant = yield* store.useAccessToken(hashed);
      if (Option.isSome(grant)) {
        const { scopes, author, caller, allowed_clients, owner_id } = grant.value;
        const role = yield* store.roleOf(owner_id);
        if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
        const client = clientOf(allowed_clients, named(req, "x-pad-client"));
        const writes = { author, client, caller, model: modelOf(req) };
        return yield* runAs(
          {
            scopes: new Set(intersectScopes(scopes, role.value.scopes)),
            userId: owner_id,
            writes,
          },
          needed,
          handler,
          req,
          store,
        );
      }
      const pat = yield* store.usePersonalToken(hashed);
      if (Option.isNone(pat)) return yield* refuse("unauthorized", 401);
      const { scopes, author, caller, allowed_clients, owner_id, expires_at } = pat.value;
      const role = yield* store.roleOf(owner_id);
      if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
      const writes =
        author === null
          ? claimed(req)
          : {
              author,
              client: clientOf(allowed_clients, named(req, "x-pad-client")),
              caller,
              model: modelOf(req),
            };
      return yield* runAs(
        {
          scopes: new Set(intersectScopes(scopes, role.value.scopes)),
          userId: owner_id,
          writes,
          expiresAt: expires_at,
        },
        needed,
        handler,
        req,
        store,
      );
    });

  const authorized = (
    handler: Handler,
    req: HttpServerRequest.HttpServerRequest,
    needed: Scope,
  ) => {
    const sent = req.headers["authorization"];
    if (!auth)
      return runAs(
        { scopes: "all", userId: DEFAULT_OWNER_ID, writes: claimed(req) },
        needed,
        handler,
        req,
        store,
      );
    if (sent === undefined) return signedIn(handler, req, needed);
    const bearer = /^Bearer\s+(\S+)$/i.exec(sent)?.[1];
    return bearer
      ? approved(handler, req, needed, bearer)
      : Effect.fail(refuse("unauthorized", 401));
  };

  // Turns refusals and the store's typed failures into error responses. Defects are bugs:
  // logged in full, answered with `internal`.
  const guard = (handler: Handler, needed: Scope) =>
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest;
      // Anyone holds a public scope, so no credential is looked at: a stale cookie or token
      // sent along to a public route changes nothing, as the health checker needs. Public routes
      // that read a user's data look up that user explicitly (e.g. share token -> ownerId).
      return yield* (
        missingScope(ANONYMOUS, needed) ? authorized(handler, req, needed) : handler
      ).pipe(
        Effect.provideService(UserStore, store.forUser(DEFAULT_OWNER_ID)),
        Effect.provideService(CurrentCredential, ANONYMOUS),
      );
    }).pipe(
      Effect.catchTags({
        HttpError: (e) =>
          Effect.succeed(errorJson(e.code, e.status, e.message, e.headers, e.said, e.position)),
        NoteNotFound: () => Effect.succeed(errorJson("noteNotFound", 404)),
        NoteExists: () => Effect.succeed(errorJson("noteExists", 409)),
        NoteChanged: () => Effect.succeed(errorJson("noteChanged", 412)),
        EditRefused: (e) =>
          Effect.succeed(
            errorJson(
              e.code,
              409,
              `edits[${e.index}]: its old text ${e.count ? `is in the note ${e.count} times` : "isn't in the note"}`,
            ),
          ),
        ActivityNotFound: () => Effect.succeed(errorJson("activityNotFound", 404)),
        RevisionNotFound: () => Effect.succeed(errorJson("revisionNotFound", 404)),
        AmbiguousTemplate: (e) =>
          Effect.succeed(
            errorJson(
              "ambiguousTemplate",
              409,
              `More than one template is titled "${e.ref}": use the id of the one you mean (${e.ids.join(", ")})`,
            ),
          ),
        RecurringTargetMissing: (e) =>
          Effect.succeed(
            errorJson(
              "recurringTargetMissing",
              409,
              `into: "${e.into}" names no live page: fix or remove it, then try again`,
            ),
          ),
        RecurringNotFound: () => Effect.succeed(errorJson("recurringNotFound", 404)),
        TemplateNotFound: () => Effect.succeed(errorJson("templateNotFound", 404)),
        ViewNotFound: () => Effect.succeed(errorJson("viewNotFound", 404)),
        ViewExists: () => Effect.succeed(errorJson("viewExists", 409)),
        ViewInTrash: () => Effect.succeed(errorJson("viewNameInTrash", 409)),
        InvalidParent: (e) =>
          Effect.succeed(errorJson("invalidParent", 400, e.reason, undefined, e)),
        InvalidViewOptions: (e) =>
          Effect.succeed(errorJson("invalidViewOptions", 400, `options: ${e.reason}`)),
        PinLimit: () => Effect.succeed(errorJson("pinLimit", 409)),
        ShareNotFound: () => Effect.succeed(errorJson("shareNotFound", 404)),
        SessionNotFound: () => Effect.succeed(errorJson("sessionNotFound", 404)),
        GrantNotFound: () => Effect.succeed(errorJson("grantNotFound", 404)),
        TokenNotFound: () => Effect.succeed(errorJson("tokenNotFound", 404)),
        InviteNotFound: () => Effect.succeed(errorJson("inviteNotFound", 404)),
        InviteExpired: () => Effect.succeed(errorJson("inviteExpired", 410)),
        UsernameTaken: () => Effect.succeed(errorJson("usernameTaken", 409)),
        SetupClosed: () => Effect.succeed(errorJson("setupClosed", 409)),
        UserNotFound: () => Effect.succeed(errorJson("userNotFound", 404)),
        LastAdmin: () => Effect.succeed(errorJson("lastAdmin", 409)),
        // The driver's error is the diagnosis (a locked, missing or corrupt file), so it is logged.
        DatabaseUnavailable: (e) =>
          Effect.as(
            Effect.logError("database unavailable", e.cause),
            errorJson("unavailable", 503),
          ),
      }),
      Effect.catchDefect((defect) =>
        Effect.as(Effect.logError("unhandled", defect), errorJson("internal", 500)),
      ),
    );

  // One route per path: each method's handler, and 405 + Allow for every other method. A route
  // declares the scope it needs; a `:public` one is held by the anonymous principal too.
  return (
    path: HttpRouter.PathInput,
    needs: Needs,
    handlers: Partial<Record<Method, Handler>>,
    options?: {
      /** Path params that are secrets: the request log shows `REDACTED` in their place. */
      redactedParams?: ReadonlyArray<string>;
    },
  ) => {
    const allow = Object.keys(handlers).join(", ");
    const redacts = (options?.redactedParams?.length ?? 0) > 0;
    declared?.set(path, needs);
    for (const method of Object.keys(handlers) as Method[])
      if (!scopeOf(needs, method)) throw new Error(`${method} ${path} declares no scope`);
    return HttpRouter.route(
      "*",
      path,
      (req) => {
        const method = req.method as Method;
        const handler = handlers[method];
        const response = handler
          ? guard(handler, scopeOf(needs, method)!)
          : Effect.succeed(errorJson("methodNotAllowed", 405, undefined, { allow }));
        return redacts ? Effect.andThen(redactPath, response) : response;
      },
      { redactedParams: options?.redactedParams },
    );
  };
};
