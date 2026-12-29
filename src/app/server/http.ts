// What the routes share: how a request is read and how a response or a refusal is written.

import { createHash } from "node:crypto";

import * as ByteSize from "effect/ByteSize";
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Schema from "effect/Schema";

import { Limit } from "@/app/storage/limit";
import { UserStore } from "@/app/storage/store";
import type { TokenLimit } from "@/modules/access/domain/schemas";
import type { ActivityQuery } from "@/modules/activity/storage/activity";
import { componentProblems } from "@/modules/blocks/domain/component-problems";
import { isDocsLang } from "@/modules/docs/domain/docs";
import type { Operation } from "@/modules/docs/server/api/operation";
import type { FormulaError } from "@/modules/formulas/domain/formula";
import { isEverydayList } from "@/modules/notes/domain/records";
import type { Edit } from "@/modules/notes/domain/replace";
import type { ListQuery } from "@/modules/notes/storage/note-search";
import { readSort } from "@/modules/properties/domain/properties";
import { isDayRelative, parseQuery } from "@/modules/search/domain/query";
import { queryProblems } from "@/modules/search/domain/query-problems";
import { LIST_LIMIT } from "@/modules/search/domain/search-filters";
import { SHARE_ADDRESSES } from "@/modules/sharing/domain/share-address";
import { isObject } from "@/modules/views/domain/layouts";
import {
  type AnsweredNote,
  type AnsweredView,
  type View,
  type Note,
  NewNote,
  NoteInput,
} from "@/shared/domain/domain";
import { ERROR_MESSAGES, type ErrorBody, type ErrorCode } from "@/shared/domain/errors";
import { NOTE_ID } from "@/shared/domain/ids";
import { LINK_HEADER } from "@/shared/domain/pages";
import type { Problem } from "@/shared/domain/problems";
import { type RuleName, type Ruled, ruled } from "@/shared/domain/rules";
import { dayIn, isTimeZone } from "@/shared/domain/time-zone";
import { failedField, failedFields, fieldRule, inputRule } from "@/shared/domain/validation";
import type {
  ActivityNotFound,
  DatabaseUnavailable,
  EditRefused,
  FileExists,
  FileInUse,
  FileLeaving,
  UploadNotFound,
  FileNotFound,
  FileQuotaReached,
  InvalidParent,
  InvalidViewOptions,
  NoteChanged,
  NoteExists,
  NoteNotFound,
  NoteTooLarge,
  PinLimit,
  RevisionNotFound,
  ShareExposed,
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
  ResetNotFound,
  ResetExpired,
  UsernameTaken,
  SetupClosed,
  UserNotFound,
  LastAdmin,
  ViewExists,
  ViewInTrash,
  ViewNotFound,
} from "@/shared/storage/errors";

import { bodyProblems, noteFields } from "./request-problems";

export type Request = HttpServerRequest.HttpServerRequest;

/** A request the API refuses, answered as `{ error: code, message }` with `status`. */
export class HttpError extends Data.TaggedError("HttpError")<{
  code: ErrorCode;
  status: number;
  /** What it says beyond its code: a rule, so no sentence goes out in English alone. */
  said?: Ruled | undefined;
  headers?: Record<string, string> | undefined;
  /** Where in a line of formulas the fault is, for `invalidFormula`, and that line. */
  position?: number | undefined;
  formula?: string | undefined;
  /** Every field that is wrong, this error being the first one's. */
  problems?: readonly Problem[] | undefined;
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
  | NoteTooLarge
  | EditRefused
  | ActivityNotFound
  | RevisionNotFound
  | ViewNotFound
  | ViewExists
  | ViewInTrash
  | InvalidParent
  | InvalidViewOptions
  | PinLimit
  | ShareExposed
  | ShareNotFound
  | FileNotFound
  | FileExists
  | FileInUse
  | FileLeaving
  | UploadNotFound
  | FileQuotaReached
  | SessionNotFound
  | GrantNotFound
  | RedirectNotFound
  | TokenNotFound
  | InviteNotFound
  | InviteExpired
  | ResetNotFound
  | ResetExpired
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
export const refuseFormula = ({ said, position, line }: FormulaError, formula = line) =>
  new HttpError({ code: "invalidFormula", status: 400, said, position, formula });

/**
 * What each of `reads` comes to, by the field or parameter it reads; refused, when any of them is,
 * with all that are, so a request with three mistakes isn't sent three times to find them.
 */
export const together = <
  const R extends Record<string, Effect.Effect<unknown, HttpError, unknown>>,
>(
  reads: R,
) =>
  Effect.gen(function* () {
    const refused: { field: string; error: HttpError }[] = [];
    const read = yield* Effect.all(
      Object.fromEntries(
        Object.entries(reads).map(([field, one]) => [
          field,
          Effect.catch(one, (error: HttpError) =>
            Effect.sync(() => void refused.push({ field, error })),
          ),
        ]),
      ),
    );
    const [first] = refused;
    if (first)
      return yield* new HttpError({
        ...pickError(first.error),
        problems: refused
          .flatMap(
            ({ field, error }): readonly Problem[] =>
              error.problems ?? [{ code: "requestInvalid", field, message: error.message }],
          )
          // Two of the reads may need the same parameter.
          .filter(({ message }, i, all) => all.findIndex((p) => p.message === message) === i),
      });
    return read as { [K in keyof R]: Effect.Success<R[K]> };
  }) as Effect.Effect<
    { [K in keyof R]: Effect.Success<R[K]> },
    HttpError,
    Effect.Services<R[keyof R]>
  >;

const pickError = ({ code, status, said, headers, position, formula }: HttpError) => ({
  code,
  status,
  said,
  headers,
  position,
  formula,
});

export const json = (data: unknown, status = 200, headers?: Record<string, string>) =>
  HttpServerResponse.jsonUnsafe(data, { status, headers });

const digest = (held: unknown) =>
  createHash("sha256").update(JSON.stringify(held)).digest("base64url");

/**
 * A note's version is its updated_at: what If-Match compares. Its ETag adds what an answer holds
 * that changes without the note, such as the page it is under going to the trash, so a client that
 * asks with If-None-Match is never told that an old answer still stands.
 */
const noteTag = (
  { updated_at, parent_id, space_id, subpages, problems }: AnsweredNote,
  limit: TokenLimit | null,
) =>
  `${updated_at}~${digest([parent_id, space_id, subpages, problems, ...(limit ? [limit] : [])]).slice(0, 12)}`;
const versionIn = (tag: string) => tag.split("~", 1)[0]!;

const noteJson = (
  note: AnsweredNote,
  limit: TokenLimit | null,
  status: number,
  headers?: Record<string, string>,
) =>
  HttpServerResponse.jsonUnsafe(note, {
    status,
    headers: { etag: `"${noteTag(note, limit)}"`, ...headers },
  });

/**
 * One note, read or just saved, with what is wrong in it. Every answer of one note is made here, so
 * no way to save a mistake is a silent one.
 */
export const answerNote = (note: Note, status = 200, headers?: Record<string, string>) =>
  Effect.gen(function* () {
    const store = yield* UserStore;
    const problems = [
      ...(yield* bodyProblems),
      ...componentProblems(note.body),
      ...(yield* store.scheduleProblems(note)),
    ];
    return noteJson({ ...note, problems }, yield* Limit, status, headers);
  });
export const errorJson = (
  code: ErrorCode,
  status: number,
  said?: Ruled,
  headers?: Record<string, string>,
  { position, formula, problems }: Pick<HttpError, "position" | "formula" | "problems"> = {},
) =>
  HttpServerResponse.jsonUnsafe(
    {
      error: code,
      message: ERROR_MESSAGES[code],
      ...said,
      ...(position !== undefined && { position }),
      ...(formula !== undefined && { formula }),
      ...(problems && { problems }),
    } satisfies ErrorBody,
    { status, headers },
  );

export const noContent = HttpServerResponse.empty({ status: 204 });

/** One view just saved, with what is wrong with its search. */
export const answerView = (view: View, status = 200, headers?: Record<string, string>) =>
  Effect.map(bodyProblems, (found) =>
    json(
      {
        ...view,
        problems: [
          ...found,
          ...queryProblems(view.query).map((problem) => ({ ...problem, field: "query" })),
        ],
      } satisfies AnsweredView,
      status,
      headers,
    ),
  );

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
 * `curl -d` and shell pipes (contracts/http-exceptions.toml).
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

/** The body as it was sent; `tooLarge` is what a longer one than `MaxBodySize` is refused with. */
export const readBytes = (req: Request, tooLarge: () => HttpError) =>
  Effect.catch(req.arrayBuffer, (error) =>
    isBodyTooLarge(error) ? Effect.fail(tooLarge()) : Effect.die(error),
  ).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const parseJson = (req: Request) =>
  Effect.mapError(req.json, (error) =>
    isBodyTooLarge(error) ? refuse("payloadTooLarge", 413) : refuse("invalidJson", 400),
  ).pipe(Effect.tap(noteFields));

export const readJson = (req: Request, accepted: readonly string[] = ["application/json"]) =>
  Effect.andThen(requireKnownType(req, accepted), parseJson(req));

/** The most a body with no text of a note in it may be. */
const SMALL_BODY = ByteSize.kibibytes(16);

/**
 * What a request sends an operation, as its schema reads it; the first field wrong names its rule.
 * Called once for a route, not for each request: it prepares the check.
 */
export const asked = <In>({ takes, rules }: Pick<Operation<In>, "takes" | "rules">) => {
  const decode = Schema.decodeUnknownEffect(takes!);
  return Effect.gen(function* () {
    const body = yield* readJson(yield* HttpServerRequest.HttpServerRequest).pipe(
      Effect.provideService(HttpIncomingMessage.MaxBodySize, SMALL_BODY),
    );
    return yield* Effect.mapError(decode(body), (error) => {
      const field = failedField(error);
      const rule = rules?.[field as keyof In] ?? rules?.body;
      const sent = isObject(body) && field !== undefined ? body[field] : undefined;
      return refuse("invalidBody", 400, typeof rule === "function" ? rule(sent) : rule);
    });
  });
};

/** An operation's answer, which only what its schema has compiles as; never kept by a cache. */
export const answered = <Out>(
  { gives }: Pick<Operation<unknown, Out>, "gives">,
  answer: NoInfer<Out>,
  headers?: Record<string, string>,
) => json(answer, gives.status, { "cache-control": "no-store", ...headers });

const decodeInput = Schema.decodeUnknownEffect(NoteInput, { errors: "all" });
const decodeNew = Schema.decodeUnknownEffect(NewNote, { errors: "all" });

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
    return yield* Effect.mapError(
      creating ? decodeNew(body) : decodeInput(body),
      (error) =>
        new HttpError({
          code: "invalidBody",
          status: 400,
          said: ruled(inputRule(error)),
          problems: failedFields(error).map((field) => ({
            code: "requestInvalid",
            field,
            message: ruled(fieldRule(field)).message,
          })),
        }),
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
    const bad = (rule: RuleName, field: string) =>
      Effect.fail(refuse("invalidBody", 400, ruled(rule, field)));
    const read = yield* together(
      Object.fromEntries(
        edits.map((e: unknown, i): [string, Effect.Effect<Edit, HttpError>] => {
          const at = `edits[${i}]`;
          if (!isObject(e)) return [at, bad("notObject", at)];
          const { old, new: replacement, replace_all } = e;
          return [
            at,
            together({
              [`${at}.old`]:
                typeof old === "string" && old
                  ? Effect.succeed(old)
                  : bad("emptyText", `${at}.old`),
              [`${at}.new`]:
                typeof replacement === "string"
                  ? Effect.succeed(replacement)
                  : bad("notText", `${at}.new`),
              [`${at}.replace_all`]:
                replace_all === undefined || typeof replace_all === "boolean"
                  ? Effect.succeed(replace_all)
                  : bad("notBoolean", `${at}.replace_all`),
            }).pipe(Effect.as({ old, new: replacement, replace_all } as Edit)),
          ];
        }),
      ),
    );
    return Object.values(read);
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
    yield* noteFields(body);
    if (!body || typeof body !== "object" || Array.isArray(body))
      return yield* refuse("invalidBody", 400, ruled("objectOrNothing"));
    return body as Record<string, unknown>;
  });

/**
 * `POST /api/notes/:id/share`: nothing, or `embeds: true` to share what its views show and
 * `links: true` the notes it links to.
 */
const shareAddress = ({ address }: Record<string, unknown>) => {
  const named = SHARE_ADDRESSES.find((a) => a === address);
  return named || address === undefined
    ? Effect.succeed(named)
    : Effect.fail(refuse("invalidBody", 400, ruled("shareAddress")));
};

export const readShareInput = (req: Request) =>
  Effect.gen(function* () {
    const body = yield* readOptionalObject(req);
    const flag = (name: "embeds" | "links") => {
      const value = body[name] ?? false;
      return typeof value === "boolean" && body[name] !== null
        ? Effect.succeed(value)
        : Effect.fail(refuse("invalidBody", 400, ruled("notBoolean", name)));
    };
    return yield* together({
      embeds: flag("embeds"),
      links: flag("links"),
      address: shareAddress(body),
    });
  });

/** The address asked for in renewing a link: undefined, the one it has. */
export const readShareAddress = (req: Request) =>
  Effect.flatMap(readOptionalObject(req), shareAddress);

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

/** If-Match against a note: its ETag, its updated_at quoted or bare, or `*` for any. */
export function matches(header: string | undefined, note: Note): boolean {
  if (header === undefined) return true;
  return entityTags(header).some((tag) => tag === "*" || versionIn(tag) === note.updated_at);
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
    const limit = yield* Limit;
    if (limit) {
      // The account's version moves with notes this credential can't see, so its answers are told
      // apart by what they hold. Read first: a refusal is never hidden by a 304.
      const answer = yield* read;
      const held = digest([limit, answer]);
      return ifNoneMatches(req, held)
        ? HttpServerResponse.empty({ status: 304, headers: revalidate(held) })
        : HttpServerResponse.jsonUnsafe(answer, { headers: revalidate(held) });
    }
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

export const wholeNumber = <const F extends number | undefined>(
  p: URLSearchParams,
  name: string,
  { least, fallback, rule }: { least: number; fallback: F; rule: RuleName },
): Effect.Effect<number | F, HttpError> =>
  Effect.suspend((): Effect.Effect<number | F, HttpError> => {
    const value = p.get(name);
    if (value === null) return Effect.succeed(fallback);
    const n = /^\d+$/.test(value) ? Number(value) : -1;
    return n >= least && Number.isSafeInteger(n)
      ? Effect.succeed(n)
      : Effect.fail(refuse("invalidParam", 400, ruled(rule, name)));
  });

/** How many to answer, `fallback` when the request doesn't say. */
export const readLimit = (p: URLSearchParams, fallback = LIST_LIMIT) =>
  wholeNumber(p, "limit", { least: 1, fallback, rule: "notCount" });

export const readPage = (p: URLSearchParams) =>
  together({
    limit: readLimit(p),
    offset: wholeNumber(p, "offset", { least: 0, fallback: 0, rule: "notOffset" }),
  });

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

const parameter = <A>(ok: boolean, value: A, rule: RuleName, ...params: string[]) =>
  ok ? Effect.succeed(value) : Effect.fail(refuse("invalidParam", 400, ruled(rule, ...params)));

/** A note's id, or `none` for the notes in no page or Space. */
const placeParam = (p: URLSearchParams, name: "parent" | "space") => {
  const place = p.get(name);
  return parameter(
    place === null || place === "none" || NOTE_ID.test(place),
    place,
    `${name}Param`,
  );
};

const sortParam = (p: URLSearchParams) => {
  const text = p.get("sort");
  const sort = text === null ? null : readSort(text);
  return parameter(text === null || sort !== null, sort, "sortParam");
};

/** The list's query string as a store query. */
export const readListQuery = (p: URLSearchParams) =>
  Effect.gen(function* () {
    const { parent, space, sort, page, pages, records, tz } = yield* together({
      parent: placeParam(p, "parent"),
      space: placeParam(p, "space"),
      sort: sortParam(p),
      page: readPage(p),
      pages: readFlag(p, "pages", false),
      records: readFlag(p, "records", false),
      tz: readTimeZone(p),
    });
    const now = yield* Clock.currentTimeMillis;
    const parsed = parseQuery(p.get("q") ?? "");
    const query: ListQuery = {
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
      ...(isDayRelative(parsed) && { today: dayIn(tz, now) }),
      ...(sort && { sort }),
      ...page,
    };
    // What an everyday list leaves out, unless the caller asks for it (notes/domain/records.ts).
    return records || !isEverydayList(query) ? query : { ...query, hideRecords: true };
  });

const sinceParam = (p: URLSearchParams) => {
  const text = p.get("since");
  const time = text === null ? undefined : Date.parse(text);
  return parameter(!Number.isNaN(time), time, "notDateTime", "since");
};

export const readActivityQuery = (p: URLSearchParams) =>
  Effect.gen(function* () {
    const { since, reviewed, page } = yield* together({
      since: sinceParam(p),
      reviewed: p.has("reviewed") ? readFlag(p, "reviewed", false) : Effect.undefined,
      page: readPage(p),
    });
    const text = (name: "author" | "client" | "caller" | "model" | "target") =>
      p.get(name)?.trim() || undefined;
    return {
      author: text("author"),
      client: text("client"),
      caller: text("caller"),
      model: text("model"),
      target: text("target"),
      ...(since !== undefined && { since: new Date(since).toISOString() }),
      ...(reviewed !== undefined && { reviewed }),
      ...page,
    } satisfies ActivityQuery;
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
