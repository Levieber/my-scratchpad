// Assembles the server's routes: each area's endpoints from its module, the API description and the PWA.
import * as Effect from "effect/Effect";
import type * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import type * as Redacted from "effect/Redacted";

import { DEFAULT_MAX_IMPORT_BYTES } from "@/modules/data/domain/archive";
import type { Bucket } from "@/server/backups";
import { Store } from "@/server/storage/store";
import { BUILD, shortCommit } from "@/shared/domain/build";

import { accountRoutes } from "./account";
import { activityRoutes } from "./activity-routes";
import { catalogRoutes } from "./catalog-routes";
import { dataRoutes } from "./data-routes";
import { llmsTxt } from "./docs/llms";
import { openapi } from "./docs/openapi";
import { errorJson, json } from "./http";
import { noteRoutes } from "./note-routes";
import { oauthRoutes } from "./oauth";
import { onboardingRoutes } from "./onboarding-routes";
import { pwaRoutes } from "./pwa";
import { recurringRoutes } from "./recurring-routes";
import { type Needs, resourceWith, withScopes } from "./resource";
import { sessionRoutes } from "./sessions";
import { shareRoutes } from "./share-routes";
import { tokenRoutes } from "./tokens";
import { trashRoutes } from "./trash-routes";
import { userRoutes } from "./users";
import { viewRoutes } from "./view-routes";

/** A browser opening an address, as opposed to a client of the API: it asks for a page. */
const asksForPage = (req: HttpServerRequest.HttpServerRequest) =>
  req.method === "GET" &&
  !new URL(req.originalUrl).pathname.startsWith("/api/") &&
  (req.headers["accept"] ?? "").includes("text/html");

/**
 * The API's routes, on the Store. With `token`, every route but the health check and a shared
 * note's needs it; `maxImportBytes` is the most one import may send; share links are on
 * `publicUrl`, else on the address each request came to; backups are in `bucket`, if any; a
 * recurring note's day is read in its own `tz:`, else in `timeZone`.
 */
export const routes = (
  auth: boolean,
  maxImportBytes = DEFAULT_MAX_IMPORT_BYTES,
  publicUrl?: string,
  bucket?: Bucket,
  timeZone = "UTC",
  missingPage?: (origin: string) => Promise<Response>,
  oauthRedirects: readonly string[] = [],
  setupToken?: Redacted.Redacted,
  trustCfProxy = false,
) =>
  HttpRouter.addAll(
    Effect.gen(function* () {
      const globalStore = yield* Store;

      const declared = new Map<string, Needs>();
      const resource = resourceWith(auth, globalStore, publicUrl, declared);

      // Annotated: inferred from a mixed list, the requirements would widen to any.
      const api: ReadonlyArray<HttpRouter.Route<never, HttpPlatform.HttpPlatform>> = [
        // Open to anyone, since a platform's checker has no token; it only says whether the
        // database answers, and never why (that goes to the log), and which build answers: the
        // commit is public anyway, in the repository.
        resource("/api/health", "health:read:public", {
          GET: Effect.as(globalStore.ping, json({ ok: true, version: shortCommit(BUILD.commit) })),
        }),

        ...sessionRoutes(resource, globalStore, auth, publicUrl, setupToken, trustCfProxy),
        ...userRoutes(resource, globalStore, auth, publicUrl, trustCfProxy),
        ...accountRoutes(resource, globalStore, publicUrl, bucket),
        ...tokenRoutes(resource, globalStore),
        ...oauthRoutes(resource, globalStore, auth, publicUrl, oauthRedirects),

        ...noteRoutes(resource),
        ...shareRoutes(resource, globalStore, publicUrl),

        ...activityRoutes(resource),
        ...catalogRoutes(resource),
        ...onboardingRoutes(resource),
        ...viewRoutes(resource),
        ...trashRoutes(resource),
        ...recurringRoutes(resource, timeZone),
        ...dataRoutes(resource, globalStore, maxImportBytes, bucket),
      ];
      // After the routes, which declare their scopes as they are made.
      const spec = withScopes(openapi, declared);

      const all: typeof api = [
        ...api,

        HttpRouter.route("GET", "/openapi.json", json(spec)),
        HttpRouter.route("GET", "/llms.txt", (req) =>
          Effect.succeed(
            HttpServerResponse.text(llmsTxt(new URL(req.originalUrl).origin, spec), {
              contentType: "text/plain; charset=utf-8",
            }),
          ),
        ),

        ...pwaRoutes,

        // Everything else, under /api or not. A browser asking for a page that isn't one is told so
        // by the app itself, which needs nothing from the server (web/main.tsx).
        HttpRouter.route("*", "*", (req) =>
          missingPage && asksForPage(req)
            ? Effect.promise(() => missingPage(new URL(req.originalUrl).origin)).pipe(
                Effect.map(HttpServerResponse.fromWeb),
              )
            : Effect.succeed(errorJson("notFound", 404)),
        ),
      ];
      return all;
    }),
  );
