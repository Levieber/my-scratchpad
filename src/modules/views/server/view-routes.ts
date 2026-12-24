// The endpoints of saved views; what they read from a request is in views.ts.
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import { answerView, authorOf, noContent, routeId } from "@/app/server/http";
import { polledUser, type Resource } from "@/app/server/resource";
import { UserStore } from "@/app/storage/store";

import { readCopy, readView } from "./views";

const request = HttpServerRequest.HttpServerRequest;

export const viewRoutes = (resource: Resource) => [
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
        return yield* answerView(created, 201, {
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
      return yield* answerView(yield* store.updateView(yield* routeId, patch, authorOf(req)));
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
      return yield* answerView(created, 201, {
        location: `/api/views/${encodeURIComponent(created.id)}`,
      });
    }),
  }),

  resource("/api/views/:id/restore", "trash:restore:self", {
    POST: Effect.gen(function* () {
      const store = yield* UserStore;
      const req = yield* request;
      return yield* answerView(yield* store.restoreView(yield* routeId, authorOf(req)));
    }),
  }),
];
