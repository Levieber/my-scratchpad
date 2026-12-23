// The endpoints that say what a scratchpad holds: its tags, properties, components, templates,
// Spaces and pins.
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import { UserStore } from "@/server/storage/store";
import { componentCatalog, componentsCatalog } from "@/shared/components";

import { authorOf, json, noContent, refuse, routeId } from "./http";
import { polledUser, type Resource } from "./resource";

const request = HttpServerRequest.HttpServerRequest;

export const catalogRoutes = (resource: Resource) => [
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
