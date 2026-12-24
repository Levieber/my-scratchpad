// The endpoints of the activity log: every write, reviewing it and undoing it.
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import { json, readActivityIds, readActivityQuery, routeId, searchParams } from "@/app/server/http";
import { polledUser, type Resource } from "@/app/server/resource";
import { UserStore } from "@/app/storage/store";
import { ActivityNotFound } from "@/shared/storage/errors";

import { activityChange, revertActivity } from "./activity";

const request = HttpServerRequest.HttpServerRequest;

export const activityRoutes = (resource: Resource) => [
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
];
