// How a request fails, apart from the client that makes it (api.ts re-exports these).
import { wordError } from "@/shared/i18n";
import type { Said } from "@/shared/rules";
import { dictionary } from "@/web/lib/lang";

export class Unauthorized extends Error {}

/** The server couldn't be reached, and the service worker had nothing cached for the request. */
export class Offline extends Error {}

/**
 * The server was reached (or may have been) and didn't answer in time. Unlike `Offline` it says
 * nothing of the connection, and a write may still have happened: the person is told to check,
 * and what was asked for is read again.
 */
export class TimedOut extends Error {}

export class ApiError extends Error {
  constructor(
    public status: number,
    /** The API's stable error code (shared/errors.ts). */
    public code: string | undefined,
    message: string,
    said: Said = {},
  ) {
    super(wordError(dictionary, { code, message, ...said })); // the code stays
  }
}

export const isApiError = (e: unknown, code: string) => e instanceof ApiError && e.code === code;

/**
 * A poll's read of a note, answered with `gone` once the note is deleted elsewhere: there is
 * nothing to tell the person at every poll, as "Note not found" would.
 */
export const unlessGone = <T, G>(read: Promise<T>, gone: G) =>
  read.catch((e: unknown): G => {
    if (isApiError(e, "noteNotFound")) return gone;
    throw e;
  });
