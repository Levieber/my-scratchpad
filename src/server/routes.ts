// The API's endpoints: one `resource` per path, each handler an Effect on the Store.
import * as ByteSize from "effect/ByteSize";
import * as Clock from "effect/Clock";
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
import { ActivityNotFound, RevisionNotFound } from "@/server/storage/errors";
import type { ListQuery } from "@/server/storage/note-search";
import { Store, UserStore, type UserStoreShape } from "@/server/storage/store";
import { DEFAULT_MAX_IMPORT_BYTES } from "@/shared/archive";
import { BUILD, shortCommit } from "@/shared/build";
import { componentsCatalog } from "@/shared/components";
import type { NoteInput, ShareResult } from "@/shared/domain";
import { readsDay } from "@/shared/formula";
import { linksById, targetsIn } from "@/shared/links";
import { dayIn } from "@/shared/properties";
import { ruled } from "@/shared/rules";
import { readClock, renderTemplate } from "@/shared/templates";
import { purgeAt, type Trash, TRASH_DAYS } from "@/shared/trash";

import { accountRoutes } from "./account";
import { activityChange, revertActivity } from "./activity";
import { listComputed, readComputing } from "./computed";
import { llmsTxt } from "./docs/llms";
import { openapi } from "./docs/openapi";
import {
  authorOf,
  errorJson,
  ifMatchOf,
  ifNoneMatches,
  json,
  noContent,
  noteJson,
  page,
  polled,
  readActivityIds,
  readActivityQuery,
  readAppendText,
  readEdits,
  readInput,
  readListQuery,
  readTimeZone,
  readRenameFrom,
  readShareInput,
  refuse,
  routeId,
  searchParams,
} from "./http";
import { noteDiff } from "./note-diff";
import { oauthRoutes } from "./oauth";
import { propertyHistory, readHistory } from "./property-history";
import { pwaRoutes } from "./pwa";
import { type Needs, resourceWith, withScopes } from "./resource";
import { sessionRoutes } from "./sessions";
import { embeddedNotes, linkedNotes, sharedNote, shareOf, sharePreview } from "./shares";
import { tokenRoutes } from "./tokens";
import { totalsFor } from "./totals";
import { exportArchive, importArchive, importLimits } from "./transfer";
import { userRoutes } from "./users";
import { readCopy, readView } from "./views";

/** The day a request's formulas and totals are read on, when what they come to changes with it. */
const formulaDay = (params: URLSearchParams) =>
  Effect.gen(function* () {
    if (!readsDay([...params.getAll("formula"), ...params.getAll("total")])) return undefined;
    const zone = yield* readTimeZone(params);
    return dayIn(zone, yield* Clock.currentTimeMillis);
  });

// The bucket's own error is for the log; a client learns only that backups can't be reached now.
const bucketDown = (e: BucketError) =>
  Effect.logError("backup bucket unreachable", e.cause).pipe(
    Effect.andThen(Effect.fail(refuse("backupsUnavailable", 502))),
  );

/**
 * The API's routes, on the Store. With `token`, every route but the health check and a shared
 * note's needs it; `maxImportBytes` is the most one import may send; share links are on
 * `publicUrl`, else on the address each request came to; backups are in `bucket`, if any; a
 * recurring note's day is read in its own `tz:`, else in `timeZone`.
 */
/** A browser opening an address, as opposed to a client of the API: it asks for a page. */
const asksForPage = (req: HttpServerRequest.HttpServerRequest) =>
  req.method === "GET" &&
  !new URL(req.originalUrl).pathname.startsWith("/api/") &&
  (req.headers["accept"] ?? "").includes("text/html");

// What a search finds, or its formulas come to, may change with the day alone, so then the day is
// part of the version and a client holding yesterday's answer isn't told it still stands.
const versionOn = (store: UserStoreShape, day: string | undefined) =>
  day ? Effect.map(store.version, (v) => `${v}-${day}`) : store.version;

const polledUser = <A, E, R>(read: (store: UserStoreShape) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(UserStore, (store) => polled(store.version, read(store)));

// `?links=id` on a write: the links in the texts the caller wrote name their notes by id
// (`[[id|Title]]`), resolved as backlinks read them, in one lookup. Without it, as typed.
const linkedById = (
  store: UserStoreShape,
  req: HttpServerRequest.HttpServerRequest,
  texts: readonly string[],
) =>
  searchParams(req).get("links") === "id" && texts.some((t) => t.includes("[["))
    ? Effect.map(store.notesNamed([...new Set(texts.flatMap(targetsIn))]), (named) =>
        texts.map((t) => linksById(t, (target) => named.get(target))),
      )
    : Effect.succeed(texts);

const fromTemplate = (
  store: UserStoreShape,
  ref: string,
  given: string | undefined,
  input: NoteInput,
) =>
  Effect.gen(function* () {
    if (given !== undefined && readClock(given) === undefined)
      return yield* refuse("invalidBody", 400, ruled("templateNow"));
    const found = yield* store.template(ref);
    const now = given ?? new Date(yield* Clock.currentTimeMillis).toISOString();
    return { ...input, ...renderTemplate(found, now, input) };
  });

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

      const origin = Effect.map(request, (req) => publicUrl ?? new URL(req.originalUrl).origin);

      // A search, polled.
      const searched = <E, R>(
        read: (store: UserStoreShape, query: ListQuery) => Effect.Effect<unknown, E, R>,
      ) =>
        Effect.gen(function* () {
          const store = yield* UserStore;
          const params = searchParams(yield* request);
          const query = yield* readListQuery(params);
          const day = query.today ?? (yield* formulaDay(params));
          return yield* polled(versionOn(store, day), read(store, query));
        });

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

        resource(
          "/api/notes",
          { GET: "notes:read:self", POST: "notes:write:self" },
          {
            GET: Effect.gen(function* () {
              const params = searchParams(yield* request);
              const computing = yield* readComputing(params);
              return yield* searched((store, query) =>
                computing ? listComputed(store, params, query, computing) : store.list(query),
              );
            }),
            POST: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              const input = yield* readInput(req, true);
              const { template: ref, now: given, ...rest } = input;
              // From a template: its title, body and tags, placeholders filled on the caller's clock.
              const made = ref === undefined ? rest : yield* fromTemplate(store, ref, given, rest);
              if (!made.body?.trim() && !made.title?.trim()) return yield* refuse("emptyNote", 400);
              const created = yield* store.create(
                {
                  ...made,
                  ...(made.body !== undefined && {
                    body: (yield* linkedById(store, req, [made.body]))[0]!,
                  }),
                },
                authorOf(req),
              );
              return noteJson(created, 201, {
                location: `/api/notes/${encodeURIComponent(created.id)}`,
              });
            }),
          },
        ),

        // The note an id names and those titled so, for a `pad-form`'s `into` and the `from` of a
        // `pad-history` or `pad-chart`: a search reads `#` and `in:` as operators and can't find a
        // title of symbols.
        resource("/api/notes/named", "notes:read:self", {
          GET: Effect.gen(function* () {
            const store = yield* UserStore;
            const name = searchParams(yield* request).get("name");
            if (!name) return yield* refuse("invalidParam", 400, ruled("nameRequired"));
            return yield* polled(store.version, store.pagesNamed(name));
          }),
        }),

        // Every page of what a search finds, counted: the same search as `GET /api/notes`.
        resource("/api/notes/count", "notes:read:self", {
          GET: searched((store, query) => Effect.map(store.count(query), (count) => ({ count }))),
        }),

        // The totals of a search (formulas over every match), overall and for each group.
        resource("/api/totals", "notes:read:self", {
          GET: Effect.gen(function* () {
            const store = yield* UserStore;
            const params = searchParams(yield* request);
            const day = yield* formulaDay(params);
            return yield* polled(versionOn(store, day), totalsFor(store, params));
          }),
        }),

        resource(
          "/api/notes/:id",
          { GET: "notes:read:self", PATCH: "notes:write:self", DELETE: "notes:delete:self" },
          {
            GET: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              const note = yield* store.get(yield* routeId);
              if (ifNoneMatches(req, note.updated_at))
                return HttpServerResponse.empty({
                  status: 304,
                  headers: { etag: `"${note.updated_at}"`, "cache-control": "private, no-cache" },
                });
              return noteJson(note, 200, { "cache-control": "private, no-cache" });
            }),
            PATCH: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              const { id: _, ...input } = yield* readInput(req);
              const patch = {
                ...input,
                ...(input.body !== undefined && {
                  body: (yield* linkedById(store, req, [input.body]))[0]!,
                }),
              };
              return noteJson(
                yield* store.update(yield* routeId, patch, authorOf(req), ifMatchOf(req)),
              );
            }),
            // To the trash: `POST …/restore` brings it back, `DELETE /api/trash/notes/:id` ends it.
            DELETE: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              yield* store.delete(yield* routeId, authorOf(req), ifMatchOf(req));
              return noContent;
            }),
          },
        ),

        resource("/api/notes/:id/restore", "trash:restore:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            return noteJson(yield* store.restore(yield* routeId, authorOf(req)));
          }),
        }),

        resource("/api/notes/:id/append", "notes:write:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            const text = yield* readAppendText(req);
            if (!text) return yield* refuse("emptyAppend", 400);
            return noteJson(
              yield* store.append(
                yield* routeId,
                (yield* linkedById(store, req, [text]))[0]!,
                authorOf(req),
                ifMatchOf(req),
              ),
            );
          }),
        }),

        resource("/api/notes/:id/replace", "notes:write:self", {
          POST: Effect.gen(function* () {
            const store = yield* UserStore;
            const req = yield* request;
            const read = yield* readEdits(req);
            const texts = yield* linkedById(
              store,
              req,
              read.map((e) => e.new),
            );
            const edits = read.map((e, i) => ({ ...e, new: texts[i]! }));
            return noteJson(
              yield* store.replace(yield* routeId, edits, authorOf(req), ifMatchOf(req)),
            );
          }),
        }),

        resource("/api/notes/:id/backlinks", "notes:read:self", {
          GET: Effect.flatMap(routeId, (id) => polledUser((store) => store.backlinks(id))),
        }),

        resource("/api/notes/:id/links", "notes:read:self", {
          GET: Effect.flatMap(routeId, (id) => polledUser((store) => store.links(id))),
        }),

        resource(
          "/api/notes/:id/links/rename",
          { GET: "notes:read:self", POST: "notes:write:self" },
          {
            GET: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              const id = yield* routeId;
              const from = searchParams(req).get("from")?.trim();
              if (!from) return yield* refuse("invalidParam", 400, ruled("emptyText", "from"));
              return json(yield* store.previewRenameLinks(id, from));
            }),
            POST: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              const id = yield* routeId;
              const from = yield* readRenameFrom(req);
              return json(yield* store.renameLinks(id, from, authorOf(req), ifMatchOf(req)));
            }),
          },
        ),

        resource("/api/notes/:id/revisions", "notes:read:self", {
          GET: Effect.gen(function* () {
            const store = yield* UserStore;
            const id = yield* routeId;
            yield* store.get(id);
            return json(yield* store.revisions(id, page(searchParams(yield* request))));
          }),
        }),

        resource("/api/notes/:id/revisions/:rev", "notes:read:self", {
          GET: Effect.gen(function* () {
            const store = yield* UserStore;
            const id = yield* routeId;
            const rev = Number((yield* HttpRouter.params)["rev"]);
            yield* store.get(id);
            if (!Number.isInteger(rev)) return yield* new RevisionNotFound({ id: rev });
            return json(yield* store.revision(id, rev));
          }),
        }),

        // How a property changed. A range such as `this-year` moves with the day, so it is part
        // of the version.
        resource("/api/notes/:id/properties/:name/history", "notes:read:self", {
          GET: Effect.gen(function* () {
            const store = yield* UserStore;
            const id = yield* routeId;
            const { name = "" } = yield* HttpRouter.params;
            const params = searchParams(yield* request);
            const { property, query, today } = yield* readHistory(name, params);
            yield* store.get(id);
            return yield* polled(
              Effect.map(store.version, (v) => `${v}-${today}`),
              Effect.map(propertyHistory(store, id, property, query, today), (h) => h.rows),
            );
          }),
        }),

        resource("/api/notes/:id/diff", "notes:read:self", {
          GET: Effect.gen(function* () {
            const store = yield* UserStore;
            return json(yield* noteDiff(store, yield* routeId, searchParams(yield* request)));
          }),
        }),

        // One link per note: POST again answers the same one (and shares the embedded and linked
        // notes it didn't before), DELETE succeeds when there is none. Both on the note, so a client
        // retries either blindly.
        resource(
          "/api/notes/:id/share",
          { GET: "shares:read:self", POST: "shares:write:self", DELETE: "shares:write:self" },
          {
            GET: Effect.gen(function* () {
              const store = yield* UserStore;
              const zone = yield* readTimeZone(searchParams(yield* request));
              return json(yield* sharePreview(store, yield* routeId, yield* origin, zone));
            }),
            POST: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              const id = yield* routeId;
              const asked = yield* readShareInput(req);
              const zone = yield* readTimeZone(searchParams(req));
              const embedded = asked.embeds ? yield* embeddedNotes(store, id, zone) : [];
              const linked = asked.links ? yield* linkedNotes(store, id) : [];
              const result = yield* store.share(
                id,
                [...embedded, ...linked].map((n) => n.id),
                authorOf(req),
              );
              const at = yield* origin;
              const membersOf = (notes: readonly { id: string }[]) =>
                notes.flatMap((n) => {
                  const row = result.members.get(n.id);
                  return row ? [shareOf(row, at)] : [];
                });
              return json(
                {
                  share: shareOf(result.share, at),
                  embedded: membersOf(embedded),
                  linked: membersOf(linked),
                } satisfies ShareResult,
                result.created ? 201 : 200,
                result.created
                  ? { location: `/api/notes/${encodeURIComponent(id)}/share` }
                  : undefined,
              );
            }),
            DELETE: Effect.gen(function* () {
              const store = yield* UserStore;
              const req = yield* request;
              yield* store.unshare(yield* routeId, authorOf(req));
              return noContent;
            }),
          },
        ),

        resource("/api/shares", "shares:read:self", {
          GET: polledUser((store) =>
            Effect.gen(function* () {
              const at = yield* origin;
              return (yield* store.shares).map((row) => shareOf(row, at));
            }),
          ),
        }),

        // Open to anyone holding a link: what a visitor reads, never kept anywhere on the way,
        // so revoking a link ends it everywhere at once. The token is the link's only secret, so
        // it stays out of the request log.
        resource(
          "/api/shared/:token",
          "shared:read:public",
          {
            GET: Effect.gen(function* () {
              const { token: shared = "" } = yield* HttpRouter.params;
              // A visitor can't correct the zone their browser names, so one unknown here is UTC.
              const zone = yield* readTimeZone(searchParams(yield* request)).pipe(
                Effect.orElseSucceed(() => "UTC"),
              );
              return HttpServerResponse.jsonUnsafe(yield* sharedNote(globalStore, shared, zone), {
                headers: { "cache-control": "no-store" },
              });
            }),
          },
          { redactedParams: ["token"] },
        ),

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
