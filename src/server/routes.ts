// The API's endpoints: one `resource` per path, each handler an Effect on the Store.
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import type * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import type * as Redacted from "effect/Redacted";

import {
  BACKUP_EVERY,
  type Bucket,
  type BucketError,
  createBackupTrigger,
  KEEP_RULE,
  listUserBackups,
  readUserBackup,
} from "@/server/backups";
import { ActivityNotFound } from "@/server/storage/errors";
import { Store, UserStore } from "@/server/storage/store";
import { DEFAULT_MAX_IMPORT_BYTES } from "@/shared/archive";
import { BUILD, shortCommit } from "@/shared/build";
import { componentsCatalog } from "@/shared/components";
import { purgeAt, type Trash, TRASH_DAYS } from "@/shared/trash";

import { accountRoutes } from "./account";
import { activityChange, revertActivity } from "./activity";
import { llmsTxt } from "./docs/llms";
import { openapi } from "./docs/openapi";
import {
  authorOf,
  errorJson,
  json,
  noContent,
  noteJson,
  readActivityIds,
  readActivityQuery,
  refuse,
  routeId,
  searchParams,
} from "./http";
import { noteRoutes } from "./note-routes";
import { oauthRoutes } from "./oauth";
import { pwaRoutes } from "./pwa";
import { type Needs, polledUser, resourceWith, withScopes } from "./resource";
import { sessionRoutes } from "./sessions";
import { shareRoutes } from "./share-routes";
import { tokenRoutes } from "./tokens";
import { exportArchive, importArchive, importLimits } from "./transfer";
import { userRoutes } from "./users";
import { readCopy, readView } from "./views";

// The bucket's own error is for the log; a client learns only that backups can't be reached now.
const bucketDown = (e: BucketError) =>
  Effect.logError("backup bucket unreachable", e.cause).pipe(
    Effect.andThen(Effect.fail(refuse("backupsUnavailable", 502))),
  );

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

      const request = HttpServerRequest.HttpServerRequest;

      const triggerBackup = bucket ? createBackupTrigger(globalStore, bucket) : undefined;
      // Annotated: inferred from a mixed list, the requirements would widen to any.
      const all: ReadonlyArray<HttpRouter.Route<never, HttpPlatform.HttpPlatform>> = [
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

        resource("/api/activity", "activity:read:self", {
          GET: polledUser((store) =>
            Effect.gen(function* () {
              const req = yield* request;
              return yield* store.activity(yield* readActivityQuery(searchParams(req)));
            }),
          ),
        }),

        // Every page of what a query of the log finds, counted.
        resource("/api/activity/count", "activity:read:self", {
          GET: polledUser((store) =>
            Effect.gen(function* () {
              const query = yield* readActivityQuery(searchParams(yield* request));
              return { count: yield* store.activityCount(query) };
            }),
          ),
        }),

        resource("/api/activity/reviewed", "activity:review:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            const ids = yield* readActivityIds(yield* request);
            return json({ reviewed: yield* store.reviewActivity(ids) });
          }),
        }),

        resource("/api/activity/revert", "activity:revert:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            return json(yield* revertActivity(store, yield* readActivityIds(yield* request)));
          }),
        }),

        resource("/api/activity/:id", "activity:read:self", {
          GET: Effect.gen(function* () {
            const store = yield* UserStore;
            const id = Number(yield* routeId);
            if (!Number.isSafeInteger(id)) return yield* new ActivityNotFound({ id });
            return json(yield* activityChange(store, yield* store.activityEntry(id)));
          }),
        }),

        resource("/api/tags", "notes:read:self", { GET: polledUser((store) => store.tags) }),

        resource("/api/properties", "notes:read:self", {
          GET: polledUser((store) => store.properties),
        }),

        // The shared component registry (TOML syntax, fields, canonical examples).
        resource("/api/components", "notes:read:self", {
          GET: Effect.succeed(json(componentsCatalog())),
        }),

        resource(
          "/api/views",
          { GET: "views:read:self", POST: "views:write:self" },
          {
            GET: polledUser((store) => store.views),
            POST: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              const view = yield* readView(req, { create: true });
              const created = yield* store.createView(view, authorOf(req));
              return json(created, 201, {
                location: `/api/views/${encodeURIComponent(created.id)}`,
              });
            }),
          },
        ),

        resource("/api/views/:id", "views:write:self", {
          PATCH: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            const patch = yield* readView(req, { create: false });
            return json(yield* store.updateView(yield* routeId, patch, authorOf(req)));
          }),
          DELETE: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            yield* store.deleteView(yield* routeId, authorOf(req));
            return noContent;
          }),
        }),

        resource("/api/views/:id/copy", "views:write:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            const { name } = yield* readCopy(req);
            const created = yield* store.copyView(yield* routeId, name, authorOf(req));
            return json(created, 201, { location: `/api/views/${encodeURIComponent(created.id)}` });
          }),
        }),

        resource("/api/views/:id/restore", "trash:restore:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            return json(yield* store.restoreView(yield* routeId, authorOf(req)));
          }),
        }),

        // "Recently deleted": what a delete moved there, and the only way to delete for good.
        resource("/api/trash", "trash:read:self", {
          GET: polledUser((store) =>
            Effect.gen(function* () {
              return {
                days: TRASH_DAYS,
                notes: yield* store.trashedNotes,
                views: (yield* store.trashedViews).map((v) => ({
                  ...v,
                  purge_at: purgeAt(v.deleted_at),
                })),
              } satisfies Trash;
            }),
          ),
        }),

        resource("/api/trash/notes/:id", "trash:purge:self", {
          DELETE: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            yield* store.purge(yield* routeId, authorOf(req));
            return noContent;
          }),
        }),

        resource("/api/trash/views/:id", "trash:purge:self", {
          DELETE: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            yield* store.purgeView(yield* routeId, authorOf(req));
            return noContent;
          }),
        }),

        resource("/api/pins", "notes:read:self", { GET: polledUser((store) => store.pins) }),

        resource("/api/templates", "notes:read:self", {
          GET: polledUser((store) => store.templates),
        }),
        resource("/api/recurring", "notes:read:self", {
          GET: polledUser((store) => store.recurring),
        }),

        resource("/api/recurring/run", "recurring:run:self", {
          POST: Effect.flatMap(UserStore, (store) =>
            Effect.map(store.runRecurring(timeZone), (created) => json({ created })),
          ),
        }),

        resource("/api/recurring/:id/run", "recurring:run:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            const made = yield* store.runRecurringNow(yield* routeId, authorOf(req));
            return json({ created: [made] });
          }),
        }),

        resource("/api/recurring/:id/skip", "recurring:run:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            return noteJson(yield* store.skipRecurring(yield* routeId, authorOf(req)));
          }),
        }),

        resource("/api/spaces", "notes:read:self", { GET: polledUser((store) => store.spaces) }),

        // PUT and DELETE on the note's id: both idempotent, so a client can retry either blindly.
        resource("/api/pins/:id", "notes:write:self", {
          PUT: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            yield* store.pin(yield* routeId, authorOf(req));
            return noContent;
          }),
          DELETE: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            yield* store.unpin(yield* routeId, authorOf(req));
            return noContent;
          }),
        }),

        // A download, so it carries a filename; the notes are all of them, not a page.
        resource("/api/export", "export:read:self", {
          GET: Effect.flatMap(UserStore, (store) =>
            Effect.flatMap(request, (req) => exportArchive(store, req)),
          ),
        }),

        // GET says what a client may send, and that this server imports at all.
        resource("/api/import", "import:write:self", {
          GET: Effect.succeed(importLimits(maxImportBytes)),
          POST: Effect.flatMap(UserStore, (store) =>
            Effect.flatMap(request, (req) =>
              importArchive(store, req, maxImportBytes).pipe(
                Effect.provideService(
                  HttpIncomingMessage.MaxBodySize,
                  ByteSize.bytes(maxImportBytes),
                ),
              ),
            ),
          ),
        }),

        // Each user lists and downloads only their own backups; admins can trigger a full snapshot
        // and receive only aggregate counts, never other users' filenames or archives.
        resource(
          "/api/backups",
          { GET: "backups:read:self", POST: "backups:write:all" },
          {
            GET: Effect.gen(function* () {
              const userStore = yield* UserStore;
              const backups = bucket
                ? yield* Effect.catchTag(
                    listUserBackups(bucket, userStore.userId),
                    "BucketError",
                    bucketDown,
                  )
                : [];
              return json({
                enabled: bucket !== undefined,
                every_hours: BACKUP_EVERY / 3_600_000,
                keep: KEEP_RULE,
                backups,
              });
            }),
            POST: Effect.gen(function* () {
              if (!triggerBackup) return yield* refuse("backupsDisabled", 503);
              const result = yield* triggerBackup().pipe(
                Effect.catchTag("BackupCooldown", (e) =>
                  Effect.fail(
                    refuse("tooManyRequests", 429, undefined, {
                      "retry-after": String(e.retryAfterSeconds),
                    }),
                  ),
                ),
                Effect.catchTag("BucketError", bucketDown),
              );
              return json(result, 201, { "cache-control": "no-store", location: "/api/backups" });
            }),
          },
        ),

        resource("/api/backups/:name", "backups:read:self", {
          GET: Effect.gen(function* () {
            const userStore = yield* UserStore;
            const { name = "" } = yield* HttpRouter.params;
            const data = bucket
              ? yield* Effect.catchTag(
                  readUserBackup(bucket, userStore.userId, name),
                  "BucketError",
                  bucketDown,
                )
              : undefined;
            if (!data) return yield* refuse("backupNotFound", 404);
            return HttpServerResponse.uint8Array(data, {
              contentType: "application/gzip",
              headers: {
                "content-disposition": `attachment; filename="${name}"`,
                "cache-control": "no-store",
              },
            });
          }),
        }),

        HttpRouter.route("GET", "/openapi.json", json(withScopes(openapi, declared))),
        HttpRouter.route("GET", "/llms.txt", (req) =>
          Effect.succeed(
            HttpServerResponse.text(llmsTxt(new URL(req.originalUrl).origin), {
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
