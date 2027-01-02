// Typed client over the HTTP API, as an Effect service. The CLI and MCP server both use
// this — never the DB directly.
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { ClientConfig } from "@/config/client";
import { normalizeModel } from "@/modules/access/domain/author";
import type { AGENT_CLIENTS } from "@/modules/access/domain/oauth";
import type { CreateTokenInput, CreatedToken, TokenSummary } from "@/modules/access/domain/schemas";
import type {
  ActivityChange,
  ActivityEntry,
  RevertResult,
} from "@/modules/activity/domain/activity";
import type { ComponentsCatalog } from "@/modules/blocks/domain/components";
import type { NamedPages } from "@/modules/blocks/domain/forms";
import type { ExportArchive, ImportResult } from "@/modules/data/domain/archive";
import type { BackupList, BackupRunResult } from "@/modules/data/domain/backups";
import type { DocsEntry, DocsPage } from "@/modules/docs/domain/docs";
import type { Onboarding, OnboardingPatch, StarterResult } from "@/modules/docs/domain/onboarding";
import type { PlaygroundInput, PlaygroundResult } from "@/modules/docs/domain/playground";
import { filePath } from "@/modules/files/domain/files";
import type { FileList, NewUpload, StoredFile, Upload } from "@/modules/files/domain/schemas";
import type { TotalsAnswer } from "@/modules/formulas/domain/formula";
import { noteLinked } from "@/modules/notes/domain/links";
import type { NoteOutline, NotePart, PartAsked } from "@/modules/notes/domain/parts";
import type { Edit } from "@/modules/notes/domain/replace";
import type { Trash } from "@/modules/notes/domain/trash";
import { ifMatchHeader } from "@/modules/notes/domain/versions";
import type { PropertyUse } from "@/modules/properties/domain/properties";
import type {
  FilterValues,
  NOTE_FILTERS,
  WRITER_FILTERS,
} from "@/modules/search/domain/search-filters";
import type { ShareAddress } from "@/modules/sharing/domain/share-address";
import type { Health } from "@/shared/domain/build";
import { clip } from "@/shared/domain/closest";
import type {
  FullRevision,
  AnsweredNote,
  AnsweredView,
  ListedNote,
  Note,
  NoteDiff,
  NewNote,
  NoteInput,
  ResolvedLink,
  RecurringRule,
  PropertyChange,
  Revision,
  Share,
  SharePreview,
  ShareResult,
  Space,
  Template,
  Tag,
  View,
  ViewPatch,
} from "@/shared/domain/domain";
import { type ErrorDetails, readError } from "@/shared/domain/errors";
import { OPERATION_HEADER, REQUEST_ID_HEADER, withRequestId } from "@/shared/domain/operations";
import { ruled } from "@/shared/domain/rules";
import type { Lang } from "@/shared/i18n";

import { renewSignIn } from "./oauth-file";

/** `GET /api/notes` parameters. `q` may carry `author:x` and `#tag` operators. */
export type ListParams = FilterValues<typeof WRITER_FILTERS & typeof NOTE_FILTERS> & {
  q?: string | undefined;
  /** Notes must carry every one of these. */
  tag?: readonly string[] | undefined;
  /** By a property (`due`, or `-due` for descending; `abs(amount)` by magnitude); the latest updated first without one. */
  sort?: string | undefined;
  /** Per-note formulas, each `name = expression`; the notes answer with their `computed` values. */
  formula?: readonly string[] | undefined;
  /** The values formulas read, each `name=value`. */
  input?: readonly string[] | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
};

/** `GET /api/totals` parameters. */
export type TotalsParams = {
  q?: string | undefined;
  /** Each `Name = formula`, as formulas/domain/formula.ts reads them. */
  total: readonly string[];
  /** `category:` (a prefix's values) or `month:<date property>`. */
  group?: string | undefined;
  tz?: string | undefined;
  /** Per-note formulas (`name = expression`) a total can aggregate (`sum(name)`). */
  formula?: readonly string[] | undefined;
  /** The values formulas and totals read, each `name=value`. */
  input?: readonly string[] | undefined;
  /** The list's order, which a total over a `running_sum` formula adds up in. */
  sort?: string | undefined;
};

/** `GET /api/notes/{id}/properties/{name}/history` parameters. */
export type HistoryParams = {
  /** The property that dates a row. */
  date?: string | undefined;
  /** `YYYY-MM-DD`, or a range such as `this-year`. */
  since?: string | undefined;
  until?: string | undefined;
  author?: string | undefined;
  order?: "asc" | "desc" | undefined;
  limit?: number | undefined;
  tz?: string | undefined;
};

/** `GET /api/activity` parameters. */
export type ActivityParams = FilterValues<typeof WRITER_FILTERS> & {
  /** ISO date-time; entries at or after this time. */
  since?: string | undefined;
  /** Only entries for this note or view id. */
  target?: string | undefined;
  reviewed?: boolean | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
};

type OptionalUndefined<T> = { [K in keyof T]?: T[K] | undefined };

export class ApiError extends Schema.TaggedError<ApiError>()("ApiError", {
  /** The HTTP status; 0 when the server couldn't be reached. */
  status: Schema.Number,
  message: Schema.String,
  /** The API's stable error code (see shared/domain/errors.ts), when the server sent one. */
  code: Schema.optional(Schema.String),
  /** The id of the request the server refused, which finds it in the server's log. */
  requestId: Schema.optional(Schema.String),
  /** What it says beyond the message: the rule, the place in a formula, every field at fault. */
  details: Schema.optional(
    Schema.declare((held): held is ErrorDetails => typeof held === "object"),
  ),
}) {
  /** The message with that id after it, for a person to pass on. */
  get told() {
    return withRequestId(this.message, this.requestId);
  }
}

// How long a request may take before the server counts as not answering: a network that drops
// packets refuses nothing, and fetch would wait for good. An archive moves a whole scratchpad, and
// gets longer.
const TIMEOUT: Duration.Input = "30 seconds";
const IMPORT_TIMEOUT: Duration.Input = "10 minutes";
const EXPORT_TIMEOUT: Duration.Input = "2 minutes";
// How long an answer that has begun may stop coming; one that is only slow has no limit.
const STALL: Duration.Input = "30 seconds";
/** A body longer than this, in bytes, is an archive or a file: no other the API takes is as long. */
const LARGE_BODY = 2 * 1024 * 1024;

export const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
type Method = (typeof METHODS)[number];

/** A request as someone worded it, for `call`. */
export type Call = {
  method: Method;
  /** From the server's address on, starting with `/`: checked by whoever read it (cli/api-request.ts). */
  path: string;
  headers: Record<string, string>;
  body?: { bytes: Uint8Array; type: string } | undefined;
};

/** The answer to a `call`, its body still to be read; `refusal` is why it isn't what was asked for. */
export type Answer = {
  status: number;
  headers: Readonly<Record<string, string | undefined>>;
  body: Stream.Stream<Uint8Array, ApiError>;
  refusal?: ApiError | undefined;
};

/** Who a request writes as, and the program driving this client when it isn't the person. */
export type Writer = { author: string; caller?: string | null | undefined };

/**
 * Who a request writes as, when not the Client's own writer: the MCP server serves many agents with
 * one Client, and sets this per tool call to the agent calling.
 */
export const WritingAs = Context.Reference<Writer | undefined>("pad/Client/WritingAs", {
  defaultValue: () => undefined,
});

/**
 * The model one call writes as, when the call itself says: an agent changes model while its MCP
 * server runs, so each tool call may name its own.
 */
export const WritingModel = Context.Reference<string | undefined>("pad/Client/WritingModel", {
  defaultValue: () => undefined,
});

/**
 * The bearer token one call is made with, in place of the Client's own: the remote MCP server
 * holds none of its own, and sets this per tool call to the one the connector presented, so the API
 * judges every call as that connector.
 */
export const CallerToken = Context.Reference<Option.Option<Redacted.Redacted>>(
  "pad/Client/CallerToken",
  { defaultValue: () => Option.none() },
);

/** The command or tool one call is made for (shared/domain/operations.ts), in place of the Client's own. */
export const Operation = Context.Reference<string | undefined>("pad/Client/Operation", {
  defaultValue: () => undefined,
});

/**
 * The id one call's requests go under, in place of one each: the remote MCP server's tools use that
 * of the request that called them, so the log ties them together.
 */
export const RequestId = Context.Reference<string | undefined>("pad/Client/RequestId", {
  defaultValue: () => undefined,
});

function query(q: Record<string, string | number | boolean | readonly string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q))
    for (const one of [v].flat())
      if (one !== undefined && one !== "") params.append(k, String(one));
  const qs = params.toString();
  return qs ? "?" + qs : "";
}

const note = (id: string) => `/api/notes/${encodeURIComponent(id)}`;
// An id is what someone typed: as it is, one with `../` in it would be another endpoint's address.
const file = (id: string) => filePath(encodeURIComponent(id));

/** A write that must be based on the note's current version: refused with 412 noteChanged if not. */
export type IfMatch = { ifMatch?: string | undefined };

/** On a write: `links: "id"` has the server store the links in the text sent as `[[id|Title]]`. */
export type LinkIds = { links?: "id" | undefined };

const linkIds = ({ links }: LinkIds = {}) => (links ? `?links=${links}` : "");

const ifMatching = ({ ifMatch }: IfMatch = {}): Record<string, string> =>
  ifMatch ? { "if-match": ifMatchHeader(ifMatch) } : {};

/** The body, once it has all come. */
const joined = (pieces: Stream.Stream<Uint8Array, ApiError>) =>
  Effect.flatMap(Stream.runCollect(pieces), (all) =>
    Effect.promise(() => new Blob(all as Uint8Array<ArrayBuffer>[]).bytes()),
  );

/** The JSON these bytes are, or an empty object when they are none. */
const jsonIn = (bytes: Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return {};
  }
};

/** Which of the scratchpad's own clients this is, as the API records it. */
type OwnClient = (typeof AGENT_CLIENTS)[number];

const make = Effect.fnUntraced(function* ({
  url,
  author,
  caller: program,
  client,
  model,
  operation: usual,
  token,
  renew,
  signIn,
  tokenInEnv = false,
  refusal,
  timeout,
}: {
  url: string;
  author: string;
  caller?: string | undefined;
  client?: OwnClient | undefined;
  /** The model its writes are by, unless a call says another. */
  model?: string | undefined;
  /** What its requests are made for, unless a call says another. */
  operation?: string | undefined;
  token: Option.Option<Redacted.Redacted>;
  /**
   * For a browser sign-in, whose access token lasts an hour: new tokens when the server refuses
   * these, or none when the sign-in is over. The request is then sent once more.
   */
  renew?: (() => Promise<Option.Option<Redacted.Redacted>>) | undefined;
  /** The command that signs in, for a refusal to name; without it, the API's own words are kept. */
  signIn?: string | undefined;
  /** Whether the token is `PAD_TOKEN`'s: a new sign-in wouldn't be used while it is there. */
  tokenInEnv?: boolean | undefined;
  /** Why nothing can be asked of the API: every request then fails with it, sent nowhere. */
  refusal?: string | undefined;
  timeout?: Duration.Input | undefined;
}) {
  let bearer = token;
  const http = yield* HttpClient.HttpClient;
  const unreachable = new ApiError({
    status: 0,
    message: `Scratchpad server not reachable at ${url}. Start it with \`pad serve\` or \`systemctl --user start scratchpad\`.`,
  });

  /** What to do about a `401`, which the API can't know: it is told no more than a token. */
  const unsigned = () => {
    if (tokenInEnv)
      return `${url} doesn't take the token in PAD_TOKEN: it is wrong, expired or revoked. Set another one there, or unset it to use your own sign-in.`;
    return Option.isSome(bearer)
      ? `${url} no longer takes this sign-in: run \`${signIn}\` to sign in again.`
      : `Not signed in to ${url}: run \`${signIn}\`.`;
  };

  /** Sends a request with the sign-in, renewed if need be, and answers before the body is read. */
  const exchange = Effect.fnUntraced(function* (
    method: Method,
    path: string,
    {
      body,
      type,
      headers = {},
      within = TIMEOUT,
      redirect = "follow",
    }: {
      body?: unknown;
      /** What the bytes in `body` are. */
      type?: string | undefined;
      headers?: Record<string, string> | undefined;
      within?: Duration.Input | undefined;
      redirect?: "follow" | "manual";
    },
  ) {
    const limit = timeout ?? within;
    const seconds = Duration.toMillis(Duration.fromInputUnsafe(limit)) / 1000;
    // A write given up on may have reached the server all the same.
    const unsure =
      method === "GET" || method === "HEAD"
        ? ""
        : " The change may or may not have been made: check before repeating it.";
    const silent = (told: string) => new ApiError({ status: 0, message: `${told}${unsure}` });
    if (refusal !== undefined) return yield* new ApiError({ status: 0, message: refusal });
    const writer: Writer = (yield* WritingAs) ?? { author, caller: program };
    // As the API would record it: a header can't carry every character an agent may put in its
    // name, and a change isn't lost over that.
    const writtenBy = normalizeModel((yield* WritingModel) ?? model);
    const writes = {
      "x-pad-author": writer.author,
      ...(client && { "x-pad-client": client }),
      ...(writer.caller && { "x-pad-caller": writer.caller }),
      ...(writtenBy && { "x-pad-model": writtenBy }),
    };
    const operation = (yield* Operation) ?? usual;
    const requestId = yield* RequestId;
    const traced = {
      ...(operation && { [OPERATION_HEADER]: operation }),
      ...(requestId && { [REQUEST_ID_HEADER]: requestId }),
    };
    const caller = yield* CallerToken;
    const send = (with_: Option.Option<Redacted.Redacted>) => {
      let request = HttpClientRequest.make(method)(url + path).pipe(
        HttpClientRequest.setHeaders(headers),
        HttpClientRequest.setHeaders(writes),
        HttpClientRequest.setHeaders(traced),
      );
      if (Option.isSome(with_))
        request = HttpClientRequest.bearerToken(request, Redacted.value(with_.value));
      if (body instanceof Uint8Array)
        request = HttpClientRequest.bodyUint8Array(request, body, type);
      else if (body !== undefined) request = HttpClientRequest.bodyJsonUnsafe(request, body);
      return Effect.mapError(http.execute(request), () => unreachable).pipe(
        Effect.provideService(FetchHttpClient.RequestInit, { redirect }),
        Effect.timeoutOrElse({
          duration: limit,
          orElse: () =>
            Effect.fail(silent(`Scratchpad server at ${url} didn't answer in ${seconds} s.`)),
        }),
      );
    };
    let res = yield* send(Option.isSome(caller) ? caller : bearer);
    // A token that was handed in is not the Client's to renew.
    if (res.status === 401 && renew && Option.isNone(caller)) {
      const next = yield* Effect.tryPromise({
        try: renew,
        catch: (error) =>
          new ApiError({
            status: 0,
            message: `Couldn't renew the sign-in (${error instanceof Error ? error.message : "failed"}): try again.`,
          }),
      });
      if (Option.isNone(next))
        return yield* new ApiError({
          status: 401,
          message: `Signed out: run \`${signIn ?? `pad login ${url}`}\` to sign in again.`,
          code: "unauthorized",
        });
      bearer = next;
      res = yield* send(next);
    }
    const pieces = res.stream.pipe(
      Stream.catchIf(
        (e) => e.reason._tag === "EmptyBodyError",
        () => Stream.empty,
      ),
      Stream.mapError(() => unreachable),
      Stream.timeoutOrElse({
        duration: timeout ?? STALL,
        orElse: () =>
          Stream.fail(silent(`Scratchpad server at ${url} stopped half way through its answer.`)),
      }),
    );
    /** Why the server refused, from the body of its answer. */
    const refused = Effect.map(joined(pieces), (said) => {
      const { code, message, ...details } = readError(jsonIn(said));
      return new ApiError({
        status: res.status,
        message:
          res.status === 401 && signIn && Option.isNone(caller)
            ? unsigned()
            : (message ?? code ?? `${url} answered ${res.status}, without saying why.`),
        code,
        requestId: res.headers[REQUEST_ID_HEADER],
        details,
      });
    });
    return { res, pieces, refused };
  });

  // Responses are trusted, not decoded: the CLI and a deployed server are often different
  // versions, and a field one side doesn't know about shouldn't turn into a failure.
  const req = <T>(
    method: Method,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    within: Duration.Input = TIMEOUT,
    /** `bytes` answers the body as it is, where it isn't JSON. */
    read: "json" | "bytes" = "json",
  ) =>
    Effect.gen(function* () {
      const { res, pieces, refused } = yield* exchange(method, path, { body, headers, within });
      if (res.status === 204) return undefined as T;
      if (res.status >= 400) return yield* yield* refused;
      const said = yield* joined(pieces);
      return (read === "bytes" ? said : jsonIn(said)) as T;
    });

  /**
   * Any request, for what has no method below. A redirect isn't followed: the API makes none, and
   * the sign-in is for this server alone.
   */
  const call = ({ method, path, headers, body }: Call): Effect.Effect<Answer, ApiError> =>
    Effect.gen(function* () {
      const { res, pieces, refused } = yield* exchange(method, path, {
        headers,
        body: body?.bytes,
        type: body?.type,
        within: (body?.bytes.length ?? 0) > LARGE_BODY ? IMPORT_TIMEOUT : EXPORT_TIMEOUT,
        redirect: "manual",
      });
      const { status, headers: told } = res;
      const answer = { status, headers: told, body: pieces };
      if (status >= 400) return { ...answer, refusal: yield* refused };
      if (status >= 300 && status !== 304)
        return {
          ...answer,
          refusal: new ApiError({
            status,
            message: `${url} answered ${status}, a redirect to ${told["location"] ?? "nowhere"}, which isn't followed: your sign-in is for ${url} alone.`,
          }),
        };
      return answer;
    });

  /** A server from before notes were read in parts has no such endpoint, which says little. */
  const inParts = <T>(read: Effect.Effect<T, ApiError>) =>
    Effect.mapError(read, (e) =>
      e.code === "notFound"
        ? new ApiError({
            status: e.status,
            code: e.code,
            requestId: e.requestId,
            message:
              "This server is older and can't read a note in parts: read the whole note, or update the server",
          })
        : e,
    );

  const pagesNamed = (name: string) => req<NamedPages>("GET", `/api/notes/named${query({ name })}`);

  return {
    call,
    /** The live note `name` is the id of, and those titled it: what `pageFor` chooses from. */
    pagesNamed,
    /** The note a `[[link]]` to `target` opens; none is refused as an id that names none is. */
    linked: (target: string) =>
      Effect.flatMap(pagesNamed(target), (named) => {
        const opened = noteLinked(target, named);
        if (opened === "ambiguous")
          return Effect.fail(
            new ApiError({ status: 400, message: ruled("noteAmbiguous", clip(target)).message }),
          );
        return opened
          ? Effect.succeed(opened)
          : Effect.fail(
              new ApiError({
                status: 404,
                code: "noteNotFound",
                message: `No note has the id or title "${clip(target)}"`,
              }),
            );
      }),
    list: (q: ListParams = {}) => req<ListedNote[]>("GET", `/api/notes${query(q)}`),
    /** How many notes the search finds, every page of them. */
    count: (q: Omit<ListParams, "limit" | "offset" | "sort" | "formula" | "input"> = {}) =>
      req<{ count: number }>("GET", `/api/notes/count${query(q)}`),
    /** The totals of a search: each `Name = formula` over every match, overall and per group. */
    totals: (q: TotalsParams) => req<TotalsAnswer>("GET", `/api/totals${query(q)}`),
    get: (id: string) => req<AnsweredNote>("GET", note(id)),
    /** The note with its sections in place of its text. */
    outline: (id: string) => inParts(req<NoteOutline>("GET", `${note(id)}/outline`)),
    /** One section or range of its lines, as the outline names and numbers them. */
    part: (id: string, asked: PartAsked) =>
      inParts(req<NotePart>("GET", `${note(id)}/part${query(asked)}`)),
    /** The notes linking to it with `[[its title]]` or `[[its id]]`. */
    backlinks: (id: string) => req<Note[]>("GET", `${note(id)}/backlinks`),
    /** Its own `[[links]]` in order, each with the note it names or null. */
    links: (id: string) => req<ResolvedLink[]>("GET", `${note(id)}/links`),
    /** Rewrites every live note's `[[from]]` / `[[from|text]]` to this note's current title. */
    renameLinks: (id: string, from: string, options?: IfMatch) =>
      req<Note[]>("POST", `${note(id)}/links/rename`, { from }, ifMatching(options)),
    create: (input: OptionalUndefined<NewNote>, options?: LinkIds) =>
      req<AnsweredNote>("POST", `/api/notes${linkIds(options)}`, input),
    update: (id: string, patch: OptionalUndefined<NoteInput>, options?: IfMatch & LinkIds) =>
      req<AnsweredNote>("PATCH", `${note(id)}${linkIds(options)}`, patch, ifMatching(options)),
    append: (id: string, text: string, options?: IfMatch & LinkIds) =>
      req<AnsweredNote>(
        "POST",
        `${note(id)}/append${linkIds(options)}`,
        { text },
        ifMatching(options),
      ),
    /** Exact-text edits of its body, in order, all or none (`POST …/replace`). */
    replace: (id: string, edits: readonly Edit[], options?: IfMatch & LinkIds) =>
      req<AnsweredNote>(
        "POST",
        `${note(id)}/replace${linkIds(options)}`,
        { edits },
        ifMatching(options),
      ),
    /** To the trash, for TRASH_DAYS; `restore` brings it back. */
    delete: (id: string, options?: IfMatch) =>
      req<void>("DELETE", note(id), undefined, ifMatching(options)),
    restore: (id: string) => req<AnsweredNote>("POST", `${note(id)}/restore`),
    tags: () => req<Tag[]>("GET", "/api/tags"),
    properties: () => req<PropertyUse[]>("GET", "/api/properties"),
    /** Registered note components: TOML rules, fields, canonical examples and sample data. */
    components: () => req<ComponentsCatalog>("GET", "/api/components"),
    /** The same, of one component. */
    component: (name: string) =>
      req<ComponentsCatalog>("GET", `/api/components/${encodeURIComponent(name)}`),
    /** A note's text and a search over sample notes; nothing is stored. */
    playground: (input: PlaygroundInput, tz?: string) =>
      req<PlaygroundResult>("POST", `/api/playground${query({ tz })}`, input),
    /** The documentation pages holding every word of `q`, or all of them. */
    docs: (q: { q?: string | undefined; lang?: Lang | undefined } = {}) =>
      req<DocsEntry[]>("GET", `/api/docs${query(q)}`),
    docsPage: (name: string, lang?: Lang) =>
      req<DocsPage>("GET", `/api/docs/${encodeURIComponent(name)}${query({ lang })}`),
    views: () => req<View[]>("GET", "/api/views"),
    createView: (view: OptionalUndefined<ViewPatch> & { name: string; query: string }) =>
      req<AnsweredView>("POST", "/api/views", view),
    /** Send only what changed: options merge into the view's, so others' survive. */
    updateView: (id: string, patch: OptionalUndefined<ViewPatch>) =>
      req<AnsweredView>("PATCH", `/api/views/${encodeURIComponent(id)}`, patch),
    /** The view again under `name`, or the first free "<name> copy" when none is given. */
    copyView: (id: string, name?: string) =>
      req<AnsweredView>("POST", `/api/views/${encodeURIComponent(id)}/copy`, { name }),
    /** To the trash; it keeps its name there. */
    deleteView: (id: string) => req<void>("DELETE", `/api/views/${encodeURIComponent(id)}`),
    restoreView: (id: string) =>
      req<AnsweredView>("POST", `/api/views/${encodeURIComponent(id)}/restore`),
    /** What is in the trash, the latest deleted first. */
    trash: () => req<Trash>("GET", "/api/trash"),
    /** Deletes a note in the trash for good (it stays in backups until they expire). */
    purge: (id: string) => req<void>("DELETE", `/api/trash/notes/${encodeURIComponent(id)}`),
    purgeView: (id: string) => req<void>("DELETE", `/api/trash/views/${encodeURIComponent(id)}`),
    /** The pinned notes, in the order they were pinned. */
    pins: () => req<Note[]>("GET", "/api/pins"),
    /** Top-level `kind:space` areas, pinned first then latest descendant activity. */
    spaces: () => req<Space[]>("GET", "/api/spaces"),
    /** The new account's checklist: its steps, and whether it is closed. */
    onboarding: () => req<Onboarding>("GET", "/api/onboarding"),
    updateOnboarding: (patch: OnboardingPatch) =>
      req<Onboarding>("PATCH", "/api/onboarding", patch),
    /** Adds the starter notes that aren't there; the others stay as they are. */
    addStarterNotes: (lang?: Lang) =>
      req<StarterResult>("POST", `/api/onboarding/starter${query({ lang })}`),
    /** The notes tagged `kind:template`, pinned first then by title. */
    templates: () => req<Template[]>("GET", "/api/templates"),
    /** The recurring notes (templates with `every:` and `next:`), soonest first. */
    recurring: () => req<RecurringRule[]>("GET", "/api/recurring"),
    /** Makes the notes that are due now. */
    runRecurring: () => req<{ created: Note[] }>("POST", "/api/recurring/run"),
    /** Makes one recurring note's next note now, whatever the day. */
    runRecurringNow: (id: string) =>
      req<{ created: Note[] }>("POST", `/api/recurring/${encodeURIComponent(id)}/run`),
    /** Moves a recurring note's `next:` one cycle on without making a note. */
    skipRecurring: (id: string) =>
      req<AnsweredNote>("POST", `/api/recurring/${encodeURIComponent(id)}/skip`),
    pin: (id: string) => req<void>("PUT", `/api/pins/${encodeURIComponent(id)}`),
    unpin: (id: string) => req<void>("DELETE", `/api/pins/${encodeURIComponent(id)}`),
    /** Every note shared by link, in the order shared. */
    shares: () => req<Share[]>("GET", "/api/shares"),
    /** The note's link, if any, and the notes its embedded views show and it links to now. */
    sharePreview: (id: string, tz?: string) =>
      req<SharePreview>("GET", `${note(id)}/share${query({ tz })}`),
    /**
     * A read-only link to the note (the same one if it has one); `embeds` also shares what its
     * embedded views show, `links` the notes it links to. `address` is for its own link.
     */
    share: (
      id: string,
      {
        embeds = false,
        links = false,
        address,
        tz,
      }: {
        embeds?: boolean | undefined;
        links?: boolean | undefined;
        address?: ShareAddress | undefined;
        tz?: string | undefined;
      } = {},
    ) =>
      req<ShareResult>(
        "POST",
        `${note(id)}/share${query({ tz })}`,
        embeds || links || address ? { embeds, links, address } : undefined,
      ),
    /** Gives its link a new secret, at `address` or the one it has; the old link stops working. */
    renewShare: (id: string, address?: ShareAddress) =>
      req<Share>("POST", `${note(id)}/share/renew`, address && { address }),
    /** Revokes its link, and those it brought in. */
    unshare: (id: string) => req<void>("DELETE", `${note(id)}/share`),
    /** Revokes the links that its own brought in, and keeps its own. */
    unshareAlong: (id: string) => req<void>("DELETE", `${note(id)}/share/along`),
    /**
     * The whole archive (version 2): every note the filters match, with history unless off, and
     * the trash too with `deleted`.
     */
    exportArchive: (
      q: Omit<ListParams, "limit" | "offset" | "formula" | "input"> = {},
      history = true,
      deleted = false,
    ) =>
      req<ExportArchive>(
        "GET",
        `/api/export${query({ ...q, history: history ? undefined : false, deleted: deleted || undefined })}`,
        undefined,
        {},
        EXPORT_TIMEOUT,
      ),
    /** An archive, or an array of notes (version 1), as parsed JSON; the server reads it. */
    importArchive: (archive: unknown) =>
      req<ImportResult>("POST", "/api/import", archive, {}, IMPORT_TIMEOUT),
    /** The account's files, or those a note mentions, and the room for more. */
    files: (q: { note?: string | undefined } = {}) => req<FileList>("GET", `/api/files${query(q)}`),
    readFile: (id: string, within?: Duration.Input) =>
      req<Uint8Array<ArrayBuffer>>("GET", file(id), undefined, {}, within, "bytes"),
    /** For good: no backup brings it back. Refused while a note uses it. */
    deleteFile: (id: string) => req<void>("DELETE", file(id)),
    /** Under an id of the caller's, so sending it again is no second file. */
    uploadFile: (id: string, name: string, data: Uint8Array, within?: Duration.Input) =>
      req<StoredFile>("POST", `/api/files${query({ id, name })}`, data, {}, within),
    /** What is left to send of a file sent in parts (modules/files/domain/send.ts). */
    startUpload: (upload: typeof NewUpload.Type, within?: Duration.Input) =>
      req<Upload>("POST", "/api/files/uploads", upload, {}, within),
    sendPart: (id: string, part: number, data: Uint8Array, within?: Duration.Input) =>
      req<Upload>("PUT", `/api/files/uploads/${id}/parts/${part}`, data, {}, within),
    completeUpload: (id: string, within?: Duration.Input) =>
      req<StoredFile>("POST", `/api/files/uploads/${id}/complete`, undefined, {}, within),
    /** Whether it answers, and the commit it was built from (absent from an older server). */
    health: () => req<Health>("GET", "/api/health"),
    /** Who the sign-in in use writes as, as the person approved it. */
    grant: () => req<{ author: string }>("GET", "/api/oauth/grant"),
    /** Personal access tokens belonging to the signed-in user. */
    tokens: () => req<TokenSummary[]>("GET", "/api/tokens"),
    createToken: (input: CreateTokenInput) => req<CreatedToken>("POST", "/api/tokens", input),
    revokeToken: (id: string) => req<void>("DELETE", `/api/tokens/${encodeURIComponent(id)}`),
    /** Your own scheduled backups, newest first; `enabled` is false for a server with no bucket. */
    backups: () => req<BackupList>("GET", "/api/backups"),
    /** Trigger a snapshot of all users now; returns aggregate stats only. */
    runBackup: () => req<BackupRunResult>("POST", "/api/backups"),
    /** A note's history, newest first. */
    revisions: (id: string, q: { limit?: number | undefined; offset?: number | undefined } = {}) =>
      req<Revision[]>("GET", `${note(id)}/revisions${query(q)}`),
    revision: (id: string, rev: number) => req<FullRevision>("GET", `${note(id)}/revisions/${rev}`),
    /** Each time a property of a note was set, changed or cleared. */
    propertyHistory: (id: string, name: string, q: HistoryParams = {}) =>
      req<PropertyChange[]>(
        "GET",
        `${note(id)}/properties/${encodeURIComponent(name)}/history${query(q)}`,
      ),
    /** The latest change by default; `since` (ISO time) for everything changed after it. */
    diff: (
      id: string,
      q: { from?: number | undefined; to?: number | undefined; since?: string | undefined } = {},
    ) => req<NoteDiff>("GET", `${note(id)}/diff${query(q)}`),
    /** Every write to the scratchpad, newest first. */
    activity: (q: ActivityParams = {}) => req<ActivityEntry[]>("GET", `/api/activity${query(q)}`),
    /** How many writes `activity` finds, whatever its `limit`. */
    activityCount: (q: Omit<ActivityParams, "limit" | "offset"> = {}) =>
      req<{ count: number }>("GET", `/api/activity/count${query(q)}`),
    /** One write, with what it changed. */
    activityChange: (id: number) => req<ActivityChange>("GET", `/api/activity/${id}`),
    /** Marks writes reviewed. */
    reviewActivity: (ids: readonly number[]) =>
      req<{ reviewed: ActivityEntry[] }>("POST", "/api/activity/reviewed", { ids }),
    /** Undoes writes, as the human, but for those changed since. */
    revertActivity: (ids: readonly number[]) =>
      req<RevertResult>("POST", "/api/activity/revert", { ids }),
  };
});

export class Client extends Context.Service<Client, Effect.Success<ReturnType<typeof make>>>()(
  "pad/Client",
) {
  /** Against an explicit server, e.g. one a test started. */
  static readonly layerWith = (options: {
    url: string;
    author: string;
    client?: OwnClient;
    token?: Option.Option<Redacted.Redacted>;
    renew?: () => Promise<Option.Option<Redacted.Redacted>>;
    /** In place of each request's own limit. */
    timeout?: Duration.Input;
  }) =>
    Layer.effect(Client, make({ token: Option.none(), ...options })).pipe(
      Layer.provide(FetchHttpClient.layer),
    );

  /**
   * Against the configured server, as one of the scratchpad's own clients: writing as the agent
   * whose sign-in it is, else as `author`.
   */
  static readonly layer = (
    client: OwnClient,
    {
      author,
      model,
      operation,
    }: { author: string; model?: string | undefined; operation?: string | undefined },
    config = ClientConfig.layer,
  ) =>
    Layer.effect(
      Client,
      Effect.gen(function* () {
        const {
          url,
          token,
          tokenInEnv,
          signIn,
          oauth,
          path,
          profile: chosen,
          otherUrl,
        } = yield* ClientConfig;
        const profile = Option.getOrUndefined(chosen);
        // An MCP server only inherits its shell's PAD_URL: nobody typed it for this.
        const other = client === "pad" ? Option.getOrUndefined(otherUrl) : undefined;
        const base = {
          url,
          client,
          model,
          operation,
          author: profile?.author ?? author,
          caller: profile?.caller,
          signIn,
          tokenInEnv,
          ...(other && {
            refusal: `PAD_URL is ${other}, and ${profile ? `the agent ${profile.name}` : path} is signed in to ${url}: nothing was sent. For ${other} with your own sign-in, run it with \`env -u ${profile ? "PAD_AGENT" : "PAD_TOKEN_FILE"} pad …\` and no --agent; for ${url}, unset PAD_URL.`,
          }),
          ...(profile?.missing && {
            refusal: `No sign-in for the agent "${profile.name}" (${path}): make it with \`${signIn}\`.`,
          }),
        };
        if (Option.isNone(oauth)) return yield* make({ ...base, token });
        // A browser sign-in: its access token is replaced when the server refuses it, from the
        // refresh token, which is whatever the file holds at that moment.
        let held = oauth.value.refresh_token;
        const renew = async () => {
          const next = await renewSignIn(path, url, held);
          if (!next) return Option.none<Redacted.Redacted>();
          held = next.refresh_token;
          return Option.some(Redacted.make(next.access_token));
        };
        return yield* make({
          ...base,
          token: Option.some(Redacted.make(oauth.value.access_token)),
          renew,
        });
      }),
    ).pipe(Layer.provide([config, FetchHttpClient.layer]));
}
