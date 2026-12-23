// What the routes share: how a request is read and how a response or a refusal is written.

import * as ByteSize from "effect/ByteSize";
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Schema from "effect/Schema";

import type { ActivityQuery } from "@/server/storage/activity";
import type {
  ActivityNotFound,
  DatabaseUnavailable,
  EditRefused,
  InvalidParent,
  InvalidViewOptions,
  NoteChanged,
  NoteExists,
  NoteNotFound,
  PinLimit,
  RevisionNotFound,
  ShareNotFound,
  AmbiguousTemplate,
  TemplateNotFound,
  RecurringNotFound,
  RecurringTargetMissing,
  SessionNotFound,
  GrantNotFound,
  RedirectNotFound,
  TokenNotFound,
  InviteNotFound,
  InviteExpired,
  UsernameTaken,
  SetupClosed,
  UserNotFound,
  LastAdmin,
  ViewExists,
  ViewInTrash,
  ViewNotFound,
} from "@/server/storage/errors";
import type { ListQuery } from "@/server/storage/note-search";
import { UserStore } from "@/server/storage/store";
import { componentProblems } from "@/shared/component-problems";
import { isDocsLang } from "@/shared/docs";
import { type AnsweredNote, type Note, NewNote, NoteInput } from "@/shared/domain";
import { ERROR_MESSAGES, type ErrorBody, type ErrorCode } from "@/shared/errors";
import type { FormulaError } from "@/shared/formula";
import { NOTE_ID } from "@/shared/ids";
import { isObject } from "@/shared/layouts";
import { LINK_HEADER } from "@/shared/pages";
import { dayIn, isTimeZone, readSort } from "@/shared/properties";
import { isDayRelative, parseQuery } from "@/shared/query";
import { isEverydayList } from "@/shared/records";
import type { Edit } from "@/shared/replace";
import { type RuleName, type Ruled, ruled } from "@/shared/rules";
import { inputRule } from "@/shared/validation";

export type Request = HttpServerRequest.HttpServerRequest;

/** A request the API refuses, answered as `{ error: code, message }` with `status`. */
export class HttpError extends Data.TaggedError("HttpError")<{
  code: ErrorCode;
  status: number;
  /** What it says beyond its code: a rule, so no sentence goes out in English alone. */
  said?: Ruled | undefined;
  headers?: Record<string, string> | undefined;
  /** Where in a formula the fault is, for `invalidFormula`. */
  position?: number | undefined;
}> {
  override get message() {
    return this.said?.message ?? ERROR_MESSAGES[this.code];
  }
}

/** Everything a handler may fail with; each becomes an error response in `guard`. */
export type Failure =
  | HttpError
  | NoteNotFound
  | NoteExists
  | NoteChanged
  | EditRefused
  | ActivityNotFound
  | RevisionNotFound
  | ViewNotFound
  | ViewExists
  | ViewInTrash
  | InvalidParent
  | InvalidViewOptions
  | PinLimit
  | ShareNotFound
  | SessionNotFound
  | GrantNotFound
  | RedirectNotFound
  | TokenNotFound
  | InviteNotFound
  | InviteExpired
  | UsernameTaken
  | SetupClosed
  | UserNotFound
  | LastAdmin
  | AmbiguousTemplate
  | TemplateNotFound
  | RecurringNotFound
  | RecurringTargetMissing
  | DatabaseUnavailable;

/** A refusal: what it says beyond its code is a rule, so every client can word it. */
export const refuse = (
  code: ErrorCode,
  status: number,
  said?: Ruled,
  headers?: Record<string, string>,
) => new HttpError({ code, status, said, headers });

/** A formula the server can't read or work out, with where in its line the fault is. */
export const refuseFormula = ({ said, position }: FormulaError) =>
  new HttpError({ code: "invalidFormula", status: 400, said, position });

export const json = (data: unknown, status = 200, headers?: Record<string, string>) =>
  HttpServerResponse.jsonUnsafe(data, { status, headers });
// The note's updated_at is its version: what If-Match compares against.
const noteJson = (note: AnsweredNote, status: number, headers?: Record<string, string>) =>
  HttpServerResponse.jsonUnsafe(note, {
    status,
    headers: { etag: `"${note.updated_at}"`, ...headers },
  });

/**
 * One note, read or just saved, with what is wrong in it. Every answer of one note is made here, so
 * no way to save a mistake is a silent one.
 */
export const answerNote = (note: Note, status = 200, headers?: Record<string, string>) =>
  Effect.gen(function* () {
    const store = yield* UserStore;
    const problems = [...componentProblems(note.body), ...(yield* store.scheduleProblems(note))];
    return noteJson({ ...note, problems }, status, headers);
  });
export const errorJson = (
  code: ErrorCode,
  status: number,
  said?: Ruled,
  headers?: Record<string, string>,
  position?: number,
) =>
  HttpServerResponse.jsonUnsafe(
    {
      error: code,
      message: ERROR_MESSAGES[code],
      ...said,
      ...(position !== undefined && { position }),
    } satisfies ErrorBody,
    { status, headers },
  );

export const noContent = HttpServerResponse.empty({ status: 204 });

const TEXT_TYPES = new Set(["text/plain", "application/x-www-form-urlencoded"]);
const NOTE_TYPES = ["application/json", "text/plain"] as const;

/** The bare `type/subtype` of Content-Type, lowercased and stripped of parameters, or undefined. */
const mediaType = (req: Request): string | undefined => {
  const raw = req.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
  return raw || undefined;
};

/** RFC 6839: `application/json` or any `<type>/<subtype>+json` structured syntax suffix. */
const isJsonType = (type: string | undefined) =>
  type !== undefined &&
  (type === "application/json" || /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+\+json$/.test(type));

/**
 * Refuses unknown media types (multipart, XML, binary, …) with `415 unsupportedMediaType` naming
 * `accepted`, plus `Accept-Patch` on a PATCH (RFC 5789 §3.1). JSON (`application/json` and any
 * `+json`), `text/plain`, `application/x-www-form-urlencoded` and untyped bodies keep working for
 * `curl -d` and shell pipes (docs/http.md).
 */
export const requireKnownType = (req: Request, accepted: readonly string[]) => {
  const type = mediaType(req);
  if (type === undefined || isJsonType(type) || TEXT_TYPES.has(type)) return Effect.void;
  const headers = req.method === "PATCH" ? { "accept-patch": accepted.join(", ") } : undefined;
  return Effect.fail(
    refuse("unsupportedMediaType", 415, ruled("contentType", type, ...accepted), headers),
  );
};

/**
 * Default request body limit applied to every route unless overridden (e.g. 16 KiB on auth/token
 * routes, `PAD_MAX_IMPORT_BYTES` on `/api/import`). Comfortably above any note body.
 */
export const DEFAULT_MAX_BODY_BYTES = ByteSize.mebibytes(2);

/** Global middleware setting `HttpIncomingMessage.MaxBodySize` to `DEFAULT_MAX_BODY_BYTES`. */
export const defaultBodyLimitMiddleware = HttpRouter.middleware(
  (handler) =>
    Effect.provideService(handler, HttpIncomingMessage.MaxBodySize, DEFAULT_MAX_BODY_BYTES),
  { global: true },
);

const isBodyTooLarge = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "reason" in error &&
  typeof error.reason === "object" &&
  error.reason !== null &&
  "reason" in error.reason &&
  error.reason.reason === "BodyTooLarge";

export const readText = (req: Request) =>
  Effect.catch(req.text, (error) =>
    isBodyTooLarge(error) ? Effect.fail(refuse("payloadTooLarge", 413)) : Effect.die(error),
  );

const parseJson = (req: Request) =>
  Effect.mapError(req.json, (error) =>
    isBodyTooLarge(error) ? refuse("payloadTooLarge", 413) : refuse("invalidJson", 400),
  );

export const readJson = (req: Request, accepted: readonly string[] = ["application/json"]) =>
  Effect.andThen(requireKnownType(req, accepted), parseJson(req));

const decodeInput = Schema.decodeUnknownEffect(NoteInput);
const decodeNew = Schema.decodeUnknownEffect(NewNote);

export function readInput(req: Request, creating: true): Effect.Effect<NewNote, Failure>;
export function readInput(req: Request, creating?: false): Effect.Effect<NoteInput, Failure>;
export function readInput(req: Request, creating = false) {
  return Effect.gen(function* () {
    yield* requireKnownType(req, NOTE_TYPES);
    // text/plain, curl -d default form encoding, or untyped is treated as the raw body.
    if (!isJsonType(mediaType(req))) return { body: yield* readText(req) } satisfies NoteInput;
    const body = yield* parseJson(req);
    // A template makes a note, so an edit naming one is a mistake, not something to ignore.
    if (!creating && isObject(body) && ("template" in body || "now" in body))
      return yield* refuse("invalidBody", 400, ruled("templateOnEdit"));
    return yield* Effect.mapError(creating ? decodeNew(body) : decodeInput(body), (error) =>
      refuse("invalidBody", 400, ruled(inputRule(error))),
    );
  });
}

/** `POST /api/notes/:id/replace`: `{ edits: [{ old, new, replace_all? }, …] }`, at least one. */
export const readEdits = (req: Request) =>
  Effect.gen(function* () {
    const body = yield* readJson(req);
    const edits = isObject(body) ? body["edits"] : undefined;
    if (!Array.isArray(edits) || edits.length === 0)
      return yield* refuse("invalidBody", 400, ruled("noEdits"));
    const read: Edit[] = [];
    for (const [i, e] of edits.entries()) {
      const bad = (rule: RuleName, field = "") =>
        refuse("invalidBody", 400, ruled(rule, `edits[${i}]${field}`));
      if (!isObject(e)) return yield* bad("notObject");
      const { old, new: replacement, replace_all } = e;
      if (typeof old !== "string" || !old) return yield* bad("emptyText", ".old");
      if (typeof replacement !== "string") return yield* bad("notText", ".new");
      if (replace_all !== undefined && typeof replace_all !== "boolean")
        return yield* bad("notBoolean", ".replace_all");
      read.push({ old, new: replacement, replace_all });
    }
    return read;
  });

export const readAppendText = (req: Request) =>
  Effect.gen(function* () {
    yield* requireKnownType(req, NOTE_TYPES);
    if (!isJsonType(mediaType(req))) return yield* readText(req);
    const body = yield* parseJson(req);
    const text = body && typeof body === "object" && "text" in body ? body["text"] : undefined;
    if (text !== undefined && typeof text !== "string")
      return yield* refuse("invalidBody", 400, ruled("notText", "text"));
    return text ?? "";
  });

const isId = (id: unknown): id is number => Number.isSafeInteger(id) && Number(id) > 0;

/** `POST /api/activity/reviewed` and `/revert`: `{ ids: [1, 2, …] }`, at least one. */
export const readActivityIds = (req: Request) =>
  Effect.gen(function* () {
    const body = yield* readJson(req);
    const ids: unknown = isObject(body) ? body["ids"] : undefined;
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every(isId))
      return yield* refuse("invalidBody", 400, ruled("entryIds"));
    return ids;
  });

/** `POST /api/notes/:id/links/rename`: `{ from: "<old title>" }`, non-empty. */
export const readRenameFrom = (req: Request) =>
  Effect.gen(function* () {
    const body = yield* readJson(req);
    const from = isObject(body) ? body["from"] : undefined;
    if (typeof from !== "string" || !from.trim())
      return yield* refuse("invalidBody", 400, ruled("emptyText", "from"));
    return from.trim();
  });

/** A body that may be left out (an empty object then), or else must be a JSON object. */
export const readOptionalObject = (req: Request) =>
  Effect.gen(function* () {
    yield* requireKnownType(req, ["application/json"]);
    const text = yield* readText(req);
    if (!text.trim()) return {};
    const body: unknown = yield* Effect.try({
      try: () => JSON.parse(text),
      catch: () => refuse("invalidJson", 400),
    });
    if (!body || typeof body !== "object" || Array.isArray(body))
      return yield* refuse("invalidBody", 400, ruled("objectOrNothing"));
    return body as Record<string, unknown>;
  });

/**
 * `POST /api/notes/:id/share`: nothing, or `embeds: true` to share what its views show and
 * `links: true` the notes it links to.
 */
export const readShareInput = (req: Request) =>
  Effect.gen(function* () {
    const body = yield* readOptionalObject(req);
    const flag = (name: "embeds" | "links") => (name in body ? body[name] : undefined);
    for (const name of ["embeds", "links"] as const)
      if (flag(name) !== undefined && typeof flag(name) !== "boolean")
        return yield* refuse("invalidBody", 400, ruled("notBoolean", name));
    return { embeds: flag("embeds") === true, links: flag("links") === true };
  });

// The tags of an If-Match or If-None-Match header, as bare strings: weak ones compare by their
// value, which is all a proxy that compresses a response leaves intact.
const entityTags = (header: string) =>
  header.split(",").map((t) =>
    t
      .trim()
      .replace(/^W\//, "")
      .replace(/^"(.*)"$/, "$1"),
  );

const tagMatches = (header: string, tag: string) => {
  const tags = entityTags(header);
  return tags.includes("*") || tags.includes(tag);
};

/** The request's If-Match, as a check of the note a write is about to change. */
export const ifMatchOf = (req: Request) => (note: Note) => matches(req.headers["if-match"], note);

/** If-Match against a note: its updated_at, quoted as in the ETag or bare, or `*` for any. */
export function matches(header: string | undefined, note: Note): boolean {
  return header === undefined || tagMatches(header, note.updated_at);
}

/** Whether the request's If-None-Match matches `tag` (RFC 9110 §13.1.2, weak comparison). */
export const ifNoneMatches = (req: Request, tag: string): boolean => {
  const held = req.headers["if-none-match"];
  return held !== undefined && tagMatches(held, tag);
};

const revalidate = (version: string) => ({
  // Weak, since a proxy may compress the body. Cached but checked on every use: a client that
  // can't be sure what changed asks, and gets a 304 instead of the list.
  etag: `W/"${version}"`,
  "cache-control": "private, no-cache",
});

/**
 * A collection that clients poll, answered in full or as a 304 when they hold its current
 * `version` (If-None-Match). A 304 skips serialising the body as well as sending it.
 */
export const polled = <E, R>(version: Effect.Effect<string>, read: Effect.Effect<unknown, E, R>) =>
  Effect.gen(function* () {
    const req = yield* HttpServerRequest.HttpServerRequest;
    // The version is read before the data: a write in between leaves the data newer than its
    // version, and the next poll just asks again. The other order could pin old data to a new one.
    const current = yield* version;
    if (ifNoneMatches(req, current))
      return HttpServerResponse.empty({ status: 304, headers: revalidate(current) });
    return HttpServerResponse.jsonUnsafe(yield* read, { headers: revalidate(current) });
  });

export const searchParams = (req: Request) => new URL(req.originalUrl).searchParams;

export const positiveInt = (p: URLSearchParams, name: string) =>
  Effect.suspend(() => {
    const value = p.get(name);
    if (value === null) return Effect.succeed(undefined);
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0)
      return Effect.fail(refuse("invalidParam", 400, ruled("notRevisionId", name)));
    return Effect.succeed(n);
  });

export const authorOf = (req: Request) =>
  req.headers["x-pad-author"]?.trim().slice(0, 64) || "human";

// A negative limit is no limit to SQLite, which would pass the cap, so it reads as none given.
export const page = (p: URLSearchParams) => {
  const limit = Number(p.get("limit") ?? 50);
  return {
    limit: limit > 0 ? limit : 50,
    offset: Math.max(Number(p.get("offset") ?? 0) || 0, 0),
  };
};

/** A true-or-false parameter, `fallback` when absent; anything else is a mistake. */
export const readFlag = (p: URLSearchParams, name: string, fallback: boolean) =>
  Effect.suspend(() => {
    const value = p.get(name);
    if (value === null) return Effect.succeed(fallback);
    if (value === "true" || value === "false") return Effect.succeed(value === "true");
    return Effect.fail(refuse("invalidParam", 400, ruled("notTrueOrFalse", name)));
  });

/** The `tz` a request reads its days in, UTC when it names none. */
export const readTimeZone = (p: URLSearchParams) =>
  Effect.suspend(() => {
    const timeZone = p.get("tz") ?? "UTC";
    return isTimeZone(timeZone)
      ? Effect.succeed(timeZone)
      : Effect.fail(refuse("invalidParam", 400, ruled("timeZone")));
  });

/** The language documentation is asked in, English when it names none. */
export const readDocsLang = (p: URLSearchParams) =>
  Effect.suspend(() => {
    const lang = p.get("lang") ?? "en";
    return isDocsLang(lang)
      ? Effect.succeed(lang)
      : Effect.fail(refuse("invalidParam", 400, ruled("docsLang")));
  });

type Read = { pages: boolean; records: boolean; timeZone: string; now: number };

/** The list's query string as a store query. */
export const readListQuery = (p: URLSearchParams) =>
  Effect.suspend((): Effect.Effect<ListQuery, HttpError> => {
    const parent = p.get("parent");
    if (parent !== null && parent !== "none" && !NOTE_ID.test(parent))
      return Effect.fail(refuse("invalidParam", 400, ruled("parentParam")));
    const space = p.get("space");
    if (space !== null && space !== "none" && !NOTE_ID.test(space))
      return Effect.fail(refuse("invalidParam", 400, ruled("spaceParam")));
    const sortParam = p.get("sort");
    const sort = sortParam === null ? null : readSort(sortParam);
    if (sortParam !== null && !sort)
      return Effect.fail(refuse("invalidParam", 400, ruled("sortParam")));
    const parsed = parseQuery(p.get("q") ?? "");
    const listed = ({ pages, timeZone, now }: Read): ListQuery => ({
      q: parsed.text || undefined,
      author: p.get("author") ?? parsed.author,
      client: p.get("client") ?? parsed.client,
      caller: p.get("caller") ?? parsed.caller,
      model: p.get("model") ?? parsed.model,
      tags: [...p.getAll("tag"), ...parsed.tags],
      anyTags: parsed.anyTags,
      notTags: parsed.notTags ?? [],
      notAuthors: parsed.notAuthors,
      notClients: parsed.notClients,
      notCallers: parsed.notCallers,
      notModels: parsed.notModels,
      ...(parsed.in !== undefined && { under: parsed.in }),
      ...(parent !== null && { parent }),
      ...(space !== null && { space }),
      ...(pages && { pages }),
      // Only a search that reads the day says it, so the rest don't change at midnight.
      ...(isDayRelative(parsed) && { today: dayIn(timeZone, now) }),
      ...(sort && { sort }),
      ...page(p),
    });
    // What an everyday list leaves out, unless the caller asks for it (shared/records.ts).
    const read = (input: Read): ListQuery => {
      const query = listed(input);
      return input.records || !isEverydayList(query) ? query : { ...query, hideRecords: true };
    };
    return Effect.map(
      Effect.all({
        pages: readFlag(p, "pages", false),
        records: readFlag(p, "records", false),
        timeZone: readTimeZone(p),
        now: Clock.currentTimeMillis,
      }),
      read,
    );
  });

export const readActivityQuery = (p: URLSearchParams) =>
  Effect.suspend((): Effect.Effect<ActivityQuery, HttpError> => {
    const sinceParam = p.get("since");
    const sinceTime = sinceParam === null ? undefined : Date.parse(sinceParam);
    if (sinceTime !== undefined && Number.isNaN(sinceTime))
      return Effect.fail(refuse("invalidParam", 400, ruled("notDateTime", "since")));
    const reviewedParam = p.get("reviewed");
    if (reviewedParam !== null && reviewedParam !== "true" && reviewedParam !== "false")
      return Effect.fail(refuse("invalidParam", 400, ruled("notTrueOrFalse", "reviewed")));
    const text = (name: "author" | "client" | "caller" | "model" | "target") =>
      p.get(name)?.trim() || undefined;
    return Effect.succeed({
      author: text("author"),
      client: text("client"),
      caller: text("caller"),
      model: text("model"),
      target: text("target"),
      ...(sinceTime !== undefined && { since: new Date(sinceTime).toISOString() }),
      ...(reviewedParam !== null && { reviewed: reviewedParam === "true" }),
      ...page(p),
    });
  });

export const staticFile = (
  path: string,
  contentType?: string,
  headers: Record<string, string> = {},
) => HttpServerResponse.file(path, { contentType, headers }).pipe(Effect.orDie);

/** The secret of the share or invite link a request is for; empty, which opens nothing, without. */
export const linkSecret = Effect.map(
  HttpServerRequest.HttpServerRequest,
  (req) => req.headers[LINK_HEADER] ?? "",
);

export const routeId = Effect.map(HttpRouter.params, (p) => p["id"] ?? "");
