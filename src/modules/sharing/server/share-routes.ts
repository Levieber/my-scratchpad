// The endpoints of share links: making and revoking them, and what a visitor holding one reads.
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import {
  authorOf,
  json,
  linkSecret,
  noContent,
  readShareAddress,
  readShareInput,
  readTimeZone,
  routeId,
  searchParams,
} from "@/app/server/http";
import { polledUser, type Resource } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import { sendFile } from "@/modules/files/server/send-file";
import type { ShareResult } from "@/shared/domain/domain";
import type { Bucket } from "@/shared/server/bucket";

import {
  candidates,
  embeddedNotes,
  linkedNotes,
  sharedFile,
  sharedNote,
  shareOf,
  sharePreview,
  textHidden,
} from "./shares";

export const shareRoutes = (
  resource: Resource,
  globalStore: Store["Service"],
  publicUrl?: string,
  bucket?: Bucket,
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
          // Read before anything is public: slow or failing after that, whoever asked would be told
          // that it wasn't shared.
          const hidden = yield* textHidden(store, id, [...embedded, ...linked], zone);
          const result = yield* store.share(
            id,
            [...embedded, ...linked].map((n) => n.id),
            authorOf(req),
            asked.address,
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
              text_hidden: yield* candidates(store, hidden),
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

    // Those that its link brought in, and not its own. On a path of its own, so that a server that
    // doesn't know it refuses: it would ignore an option of the DELETE above, and revoke them all.
    resource("/api/notes/:id/share/along", "shares:write:self", {
      DELETE: Effect.gen(function* () {
        const store = yield* UserStore;
        const req = yield* request;
        yield* store.unshareAlong(yield* routeId, authorOf(req));
        return noContent;
      }),
    }),

    // A new secret for the link it has. Not safe to retry blindly: each call ends the link before.
    resource("/api/notes/:id/share/renew", "shares:write:self", {
      POST: Effect.gen(function* () {
        const store = yield* UserStore;
        const req = yield* request;
        const id = yield* routeId;
        const address = yield* readShareAddress(req);
        const row = yield* store.renewShare(id, authorOf(req), address);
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

    resource("/api/shared/files/:id", "shared:read:public", {
      GET: Effect.gen(function* () {
        const { file, ownerId } = yield* sharedFile(globalStore, yield* linkSecret, yield* routeId);
        return yield* sendFile(bucket, ownerId, file, "no-store");
      }),
    }),
  ];
};
