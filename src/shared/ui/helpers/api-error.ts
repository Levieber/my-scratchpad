// How a request fails, apart from the client that makes it (api.ts re-exports these).
import { type ErrorCode, readError } from "@/shared/domain/errors";
import { REQUEST_ID_HEADER } from "@/shared/domain/operations";
import type { RuleName, Said } from "@/shared/domain/rules";
import { wordError } from "@/shared/i18n";
import { dictionary, t } from "@/shared/ui/helpers/lang";

export class Unauthorized extends Error {}

/** The server couldn't be reached, and the service worker had nothing cached for the request. */
export class Offline extends Error {}

/**
 * The server was reached (or may have been) and didn't answer in time. Unlike `Offline` it says
 * nothing of the connection, and a write may still have happened: the person is told to check,
 * and what was asked for is read again.
 */
export class TimedOut extends Error {
  /** `slept`: the device did during the wait, whose length then says nothing of the server. */
  constructor(readonly slept = false) {
    super();
  }
}

/** The server answered, and a change that hasn't reached it yet may make the answer another. */
export class Unsettled extends Error {}

/** Work of many requests that was cut on the way; its message is the person's words for how far it got. */
export class Interrupted extends Error {}

/** What a proxy in front of the server refuses by itself, as the code the API has for it. */
const PROXY_CODES: Readonly<Record<number, ErrorCode>> = {
  413: "payloadTooLarge",
  429: "tooManyRequests",
};

/**
 * A refusal without a code isn't the API's: a proxy answered for it, with a page or words of its
 * own that say nothing to the person, so only the status is read.
 */
const wordStatus = (status: number) => {
  const code = PROXY_CODES[status];
  if (code) return dictionary.errors[code];
  return status >= 500 ? t.shell.serverDown : t.shell.notDone;
};

export class ApiError extends Error {
  readonly rule: RuleName | undefined;
  /** What the rule's sentence names. */
  readonly params: readonly string[];

  constructor(
    public status: number,
    /** The API's stable error code (shared/domain/errors.ts). */
    public code: string | undefined,
    message: string,
    said: Said = {},
    /** The id of the request, if the server gave one: what finds it in the server's log. */
    public requestId?: string,
  ) {
    super(
      code === undefined ? wordStatus(status) : wordError(dictionary, { code, message, ...said }),
    );
    this.rule = said.rule;
    this.params = said.params ?? [];
  }
}

/** The JSON of `res`, or the `ApiError` it amounts to. */
export async function answerOf(res: Response): Promise<unknown> {
  const requestId = res.headers.get(REQUEST_ID_HEADER) ?? undefined;
  const data: unknown = await res.json().catch(() => undefined);
  if (res.ok && data !== undefined) return data;
  // A success that can't be read isn't the server's either (a proxy's or a captive network's
  // page): a bad gateway, whatever status it came with.
  if (res.ok) throw new ApiError(502, undefined, "", {}, requestId);
  const { code, message, ...said } = readError(data);
  throw new ApiError(res.status, code, message ?? code ?? "", said, requestId);
}

/**
 * The id of the request behind a failure of the server's, for the person to report. A refusal
 * (`Note not found`) already says what there is to know, so an id there would only be noise.
 */
export const reportableId = (e: unknown) =>
  e instanceof ApiError && e.status >= 500 ? e.requestId : undefined;

/** `words` about `e`, with that id after them. */
export const withReportableId = (words: string, e: unknown) => {
  const id = reportableId(e);
  return id ? `${words} ${t.shell.requestId(id)}` : words;
};

/**
 * Any failure in the person's words, the same for the same failure. An error of the browser's
 * (a `TypeError`, a `DOMException`) speaks English and to programmers, so its message is never
 * shown.
 */
export const wording = (e: unknown) => {
  if (e instanceof ApiError || e instanceof Interrupted) return e.message;
  if (e instanceof TimedOut) return t.shell.timedOut;
  if (e instanceof Unsettled) return t.shell.unsettled;
  return e instanceof Offline ? t.shell.signInOffline : t.shell.notDone;
};

/** What to show for a failure: its wording, and the request's id when it is worth reporting. */
export const explain = (e: unknown) => withReportableId(wording(e), e);

export const isApiError = (e: unknown, code: string) => e instanceof ApiError && e.code === code;

/**
 * Whether the server itself turned the request down. A proxy's `403` or `404` carries no code and
 * says nothing of the note or the page asked for, so nothing may be concluded from it.
 */
export const isRefusal = (e: unknown): e is ApiError =>
  e instanceof ApiError && e.code !== undefined && e.status < 500;

/**
 * A poll's read of a note, answered with `gone` once the note is deleted elsewhere: there is
 * nothing to tell the person at every poll, as "Note not found" would.
 */
export const unlessGone = <T, G>(read: Promise<T>, gone: G) =>
  read.catch((e: unknown): G => {
    if (isApiError(e, "noteNotFound") || isApiError(e, "docsPageNotFound")) return gone;
    throw e;
  });
