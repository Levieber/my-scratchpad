// The endpoints of notes: the searches over them, and each note with its links and history.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import {
  answered,
  answerNote,
  authorOf,
  ifMatchOf,
  ifNoneMatches,
  json,
  noContent,
  polled,
  readAppendText,
  readEdits,
  readInput,
  readListQuery,
  readPage,
  readRenameFrom,
  readTimeZone,
  refuse,
  routeId,
  searchParams,
  together,
  wholeNumber,
} from "@/app/server/http";
import { polledUser, type Resource, wholeAccount } from "@/app/server/resource";
import { UserStore, type UserStoreShape } from "@/app/storage/store";
import { readsDay } from "@/modules/formulas/domain/formula";
import { linksById, targetsIn } from "@/modules/notes/domain/links";
import { outlineOf, partOf } from "@/modules/notes/domain/parts";
import { readClock, renderTemplate, templateOutgrows } from "@/modules/notes/domain/templates";
import type { ListQuery } from "@/modules/notes/storage/note-search";
import { propertyHistory, readHistory } from "@/modules/properties/server/property-history";
import { listComputed, readComputing } from "@/modules/views/server/computed";
import { totalsFor } from "@/modules/views/server/totals";
import type { NoteInput } from "@/shared/domain/domain";
import { ruled } from "@/shared/domain/rules";
import { dayIn } from "@/shared/domain/time-zone";
import { NoteTooLarge, RevisionNotFound } from "@/shared/storage/errors";

import { noteDiff } from "./note-diff";
import { readOutline, readPart } from "./part-operations";

const request = HttpServerRequest.HttpServerRequest;

/** The day a request's formulas and totals are read on, when what they come to changes with it. */
const formulaDay = (params: URLSearchParams) =>
  Effect.gen(function* () {
    if (!readsDay([...params.getAll("formula"), ...params.getAll("total")])) return undefined;
    const zone = yield* readTimeZone(params);
    return dayIn(zone, yield* Clock.currentTimeMillis);
  });

// What a search finds, or its formulas come to, may change with the day alone, so then the day is
// part of the version and a client holding yesterday's answer isn't told it still stands.
const versionOn = (store: UserStoreShape, day: string | undefined) =>
  day ? Effect.map(store.version, (v) => `${v}-${day}`) : store.version;

// `?links=id` on a write: the links in the texts the caller wrote name their notes by id
// (`[[id|Title]]`), resolved as backlinks read them, in one lookup. Without it, as typed.
const linkedById = (
  store: UserStoreShape,
  req: HttpServerRequest.HttpServerRequest,
  texts: readonly string[],
) =>
  Effect.gen(function* () {
    const links = searchParams(req).get("links");
    if (links === null) return texts;
    if (links !== "id") return yield* refuse("invalidParam", 400, ruled("linksById"));
    if (!texts.some((t) => t.includes("[["))) return texts;
    const named = yield* store.notesNamed([...new Set(texts.flatMap(targetsIn))]);
    return texts.map((t) => linksById(t, (target) => named.get(target)));
  });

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
    if (templateOutgrows(found, input)) return yield* new NoteTooLarge();
    const now = given ?? new Date(yield* Clock.currentTimeMillis).toISOString();
    return { ...input, ...renderTemplate(found, now, input) };
  });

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

/** An empty name is a mistake: read as none, it would answer the whole note. */
const partNamed = (params: URLSearchParams, name: "section" | "lines") => {
  const value = params.get(name) ?? undefined;
  return value?.trim() === ""
    ? Effect.fail(refuse("invalidParam", 400, ruled("emptyText", name)))
    : Effect.succeed(value);
};

const partCount = (params: URLSearchParams, name: "from_char" | "max_chars") =>
  wholeNumber(params, name, { least: 1, fallback: undefined, rule: "notCount" });

/** Which part of a note a request asks for. */
const readAsked = (params: URLSearchParams) =>
  together({
    section: partNamed(params, "section"),
    lines: partNamed(params, "lines"),
    from_char: partCount(params, "from_char"),
    max_chars: partCount(params, "max_chars"),
  });

export const noteRoutes = (resource: Resource) => [
  resource(
    "/api/notes",
    { GET: "notes:read:self", POST: "notes:write:self" },
    {
      GET: Effect.gen(function* () {
        const params = searchParams(yield* request);
        const { formula: computing } = yield* together({
          query: readListQuery(params),
          formula: readComputing(params),
        });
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
        return yield* answerNote(created, 201, {
          location: `/api/notes/${encodeURIComponent(created.id)}`,
        });
      }),
    },
  ),

  // The note an id names and those titled so, for a `pad-form`'s `into` and the `from` of a
  // `pad-history` or `pad-chart`: a search reads `#` and `in:` as operators and can't find a
  // title of symbols. `link` is the one a `[[link]]` opens, which the other two can't tell: an id
  // is found there whatever its capitals, and titles shared by several notes are in no order.
  resource("/api/notes/named", "notes:read:self", {
    GET: Effect.gen(function* () {
      const store = yield* UserStore;
      const name = searchParams(yield* request).get("name");
      if (!name) return yield* refuse("invalidParam", 400, ruled("nameRequired"));
      const target = name.trim();
      return yield* polled(
        store.version,
        Effect.gen(function* () {
          const pages = yield* store.pagesNamed(name);
          const linked = yield* store.notesNamed(target ? [target] : []);
          return { ...pages, link: linked.get(target) ?? null };
        }),
      );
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
        const headers = { "cache-control": "private, no-cache" };
        const answer = yield* answerNote(note, 200, headers);
        const etag = answer.headers["etag"]!;
        return ifNoneMatches(req, etag.slice(1, -1))
          ? HttpServerResponse.empty({ status: 304, headers: { etag, ...headers } })
          : answer;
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
        return yield* answerNote(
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
      return yield* answerNote(yield* store.restore(yield* routeId, authorOf(req)));
    }),
  }),

  resource("/api/notes/:id/append", "notes:write:self", {
    POST: Effect.gen(function* () {
      const store = yield* UserStore;
      const req = yield* request;
      const text = yield* readAppendText(req);
      if (!text) return yield* refuse("emptyAppend", 400);
      return yield* answerNote(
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
      return yield* answerNote(
        yield* store.replace(yield* routeId, edits, authorOf(req), ifMatchOf(req)),
      );
    }),
  }),

  resource("/api/notes/:id/outline", "notes:read:self", {
    GET: Effect.gen(function* () {
      const store = yield* UserStore;
      const { body, ...note } = yield* store.get(yield* routeId);
      return answered(readOutline, { ...note, ...outlineOf(body) });
    }),
  }),

  resource("/api/notes/:id/part", "notes:read:self", {
    GET: Effect.gen(function* () {
      const store = yield* UserStore;
      const id = yield* routeId;
      const asked = yield* readAsked(searchParams(yield* request));
      const { title, updated_at, body } = yield* store.get(id);
      const found = partOf(body, asked);
      if ("refused" in found)
        return yield* found.missing
          ? refuse("sectionNotFound", 404, found.refused)
          : refuse("invalidParam", 400, found.refused);
      return answered(readPart, { id, title, updated_at, ...found });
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
    GET: wholeAccount(
      Effect.gen(function* () {
        const store = yield* UserStore;
        const id = yield* routeId;
        yield* store.get(id);
        return json(yield* store.revisions(id, yield* readPage(searchParams(yield* request))));
      }),
    ),
  }),

  resource("/api/notes/:id/revisions/:rev", "notes:read:self", {
    GET: wholeAccount(
      Effect.gen(function* () {
        const store = yield* UserStore;
        const id = yield* routeId;
        const rev = Number((yield* HttpRouter.params)["rev"]);
        yield* store.get(id);
        if (!Number.isInteger(rev)) return yield* new RevisionNotFound({ id: rev });
        return json(yield* store.revision(id, rev));
      }),
    ),
  }),

  // How a property changed. A range such as `this-year` moves with the day, so it is part
  // of the version.
  resource("/api/notes/:id/properties/:name/history", "notes:read:self", {
    GET: wholeAccount(
      Effect.gen(function* () {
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
    ),
  }),

  resource("/api/notes/:id/diff", "notes:read:self", {
    GET: wholeAccount(
      Effect.gen(function* () {
        const store = yield* UserStore;
        return json(yield* noteDiff(store, yield* routeId, searchParams(yield* request)));
      }),
    ),
  }),
];
