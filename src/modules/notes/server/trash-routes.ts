// The endpoints of the trash: what is in it, and deleting for good.
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import { authorOf, noContent, routeId } from "@/app/server/http";
import { polledUser, type Resource } from "@/app/server/resource";
import { UserStore } from "@/app/storage/store";
import { purgeAt, type Trash, TRASH_DAYS } from "@/modules/notes/domain/trash";

const request = HttpServerRequest.HttpServerRequest;

export const trashRoutes = (resource: Resource) => [
  // "Trash": what a delete moved there, and the only way to delete for good.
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
];
