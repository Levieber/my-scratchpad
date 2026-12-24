// The endpoints of share links: making and revoking them, and what a visitor holding one reads.
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import {
  authorOf,
  json,
  linkSecret,
  noContent,
  readShareInput,
  readTimeZone,
  routeId,
  searchParams,
} from "@/app/server/http";
import { polledUser, type Resource } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import type { ShareResult } from "@/shared/domain/domain";

import { embeddedNotes, linkedNotes, sharedNote, shareOf, sharePreview } from "./shares";

export const shareRoutes = (
  resource: Resource,
  globalStore: Store["Service"],
  publicUrl?: string,
) => {
  const request = HttpServerRequest.HttpServerRequest;

  const origin = Effect.map(request, (req) => publicUrl ?? new URL(req.originalUrl).origin);

  /** What a visitor holding `secret` reads. */
  const visited = (secret: string) =>
    Effect.gen(function* () {
      // A visitor can't correct the zone their browser names, so one unknown here is UTC.
      const zone = yield* readTimeZone(searchParams(yield* request)).pipe(
        Effect.orElseSucceed(() => "UTC"),
      );
      return HttpServerResponse.jsonUnsafe(yield* sharedNote(globalStore, secret, zone), {
        headers: { "cache-control": "no-store" },
      });
    });

  return [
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
            result.created ? { location: `/api/notes/${encodeURIComponent(id)}/share` } : undefined,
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

    // A new secret for the link it has. Not safe to retry blindly: each call ends the link before.
    resource("/api/notes/:id/share/renew", "shares:write:self", {
      POST: Effect.gen(function* () {
        const store = yield* UserStore;
        const row = yield* store.renewShare(yield* routeId, authorOf(yield* request));
        return json(shareOf(row, yield* origin));
      }),
    }),

    resource("/api/shares", "shares:read:self", {
      GET: polledUser((store) =>
        Effect.gen(function* () {
          const at = yield* origin;
          return (yield* store.shares).map((row) => shareOf(row, at));
        }),
      ),
    }),

    // Open to anyone holding a link: what a visitor reads, never kept anywhere on the way,
    // so revoking a link ends it everywhere at once.
    resource("/api/shared/note", "shared:read:public", {
      GET: Effect.flatMap(linkSecret, visited),
    }),

    // The same with the secret in the address, for clients that send it there. It is the link's
    // only secret, so it stays out of the request log.
    resource(
      "/api/shared/:token",
      "shared:read:public",
      {
        GET: Effect.flatMap(HttpRouter.params, ({ token = "" }) => visited(token)),
      },
      { redactedParams: ["token"] },
    ),
  ];
};
