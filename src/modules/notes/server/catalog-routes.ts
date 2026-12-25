// The endpoints that say what a scratchpad holds (its tags, properties, templates, Spaces and pins)
// and how to use it (its components and documentation).
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import {
  authorOf,
  json,
  noContent,
  readDocsLang,
  readTimeZone,
  refuse,
  routeId,
  searchParams,
} from "@/app/server/http";
import { polledUser, type Resource } from "@/app/server/resource";
import { UserStore } from "@/app/storage/store";
import { componentCatalog, componentsCatalog } from "@/modules/blocks/domain/components";
import { docsPage, searchDocs } from "@/modules/docs/server/manual/pages";
import { componentPreviews } from "@/modules/docs/server/manual/previews";
import type { DocsSettings } from "@/modules/docs/server/manual/settings";
import { oneOfFew, readPlayground, runPlayground } from "@/modules/docs/server/playground";

const request = HttpServerRequest.HttpServerRequest;

export const catalogRoutes = (resource: Resource, settings: DocsSettings) => [
  resource("/api/tags", "notes:read:self", { GET: polledUser((store) => store.tags) }),

  resource("/api/properties", "notes:read:self", {
    GET: polledUser((store) => store.properties),
  }),

  // The shared component registry (TOML syntax, fields, canonical examples).
  resource("/api/components", "notes:read:self", {
    GET: Effect.succeed(json(componentsCatalog())),
  }),

  resource("/api/components/:name", "notes:read:self", {
    GET: Effect.gen(function* () {
      const { name = "" } = yield* HttpRouter.params;
      const catalog = componentCatalog(name);
      if (!catalog) return yield* refuse("componentNotFound", 404);
      return json(catalog);
    }),
  }),

  resource("/api/components/:name/previews", "notes:read:self", {
    GET: Effect.gen(function* () {
      const { name = "" } = yield* HttpRouter.params;
      const previews = yield* componentPreviews(name);
      if (!previews) return yield* refuse("componentNotFound", 404);
      return json(previews);
    }),
  }),

  // It takes a body and stores nothing, so whoever may read notes may run it.
  resource("/api/playground", "notes:read:self", {
    POST: Effect.gen(function* () {
      const req = yield* request;
      const tz = yield* readTimeZone(searchParams(req));
      return json(yield* oneOfFew(runPlayground(yield* readPlayground(req), tz)));
    }),
  }),

  resource("/api/docs", "notes:read:self", {
    GET: Effect.gen(function* () {
      const params = searchParams(yield* request);
      return json(searchDocs(params.get("q") ?? "", yield* readDocsLang(params), settings));
    }),
  }),

  resource("/api/docs/:name", "notes:read:self", {
    GET: Effect.gen(function* () {
      const { name = "" } = yield* HttpRouter.params;
      const page = docsPage(name, yield* readDocsLang(searchParams(yield* request)), settings);
      if (!page) return yield* refuse("docsPageNotFound", 404);
      return json(page);
    }),
  }),

  resource("/api/pins", "notes:read:self", { GET: polledUser((store) => store.pins) }),

  resource("/api/templates", "notes:read:self", {
    GET: polledUser((store) => store.templates),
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
];
