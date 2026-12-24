// The endpoints of recurring notes: listing them, and making or skipping the next one.
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import { answerNote, authorOf, json, routeId } from "@/app/server/http";
import { polledUser, type Resource } from "@/app/server/resource";
import { UserStore } from "@/app/storage/store";

const request = HttpServerRequest.HttpServerRequest;

export const recurringRoutes = (resource: Resource, timeZone: string) => [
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
      return yield* answerNote(yield* store.skipRecurring(yield* routeId, authorOf(req)));
    }),
  }),
];
