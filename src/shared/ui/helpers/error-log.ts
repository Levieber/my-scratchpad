// The one place the PWA's failures are recorded: the console, and whoever listens (diagnostics, a
// report). What it records can leave the device, so it never holds what a person wrote, nor a
// token: no message is copied, since one may quote a note, a title or an address.
import { ERROR_MESSAGES, isErrorCode } from "@/shared/domain/errors";
import type { RuleName } from "@/shared/domain/rules";
import { ApiError, Offline, TimedOut, Unauthorized } from "@/shared/ui/helpers/api-error";

/** What the app was doing: a fixed list, so an action can't carry content. */
export type LoggedAction = "read" | "write" | "sync" | "render" | "keepTyped" | "uncaught";

export type LoggedError = {
  kind: "api" | "timeout" | "unexpected";
  action: LoggedAction;
  /** Whether the person is told of it; otherwise it happened in the background. */
  shown: boolean;
  timestamp: string;
  /** The API's own sentence for the code, or the name of the error's type. */
  rawMessage: string;
  code?: string;
  rule?: RuleName;
  status?: number;
  /** Finds the request in the server's log. */
  requestId?: string;
  /** Where in the app's scripts an unexpected error happened. */
  stack?: string;
};

const listeners = new Set<(event: LoggedError) => void>();

/** Hears each error logged from now on, until the answered function is called. */
export function onErrorEvent(fn: (event: LoggedError) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** The frames of a stack, without the message some browsers put before them. */
function framesOf({ message, stack = "" }: Error) {
  const from = message ? stack.indexOf(message) : -1;
  return stack
    .slice(from < 0 ? 0 : from + message.length)
    .split("\n")
    .filter((line) => /:\d+:\d+\)?$/.test(line))
    .map((line) => line.trim())
    .join("\n");
}

function describe(e: unknown): Pick<LoggedError, "kind" | "rawMessage"> & Partial<LoggedError> {
  if (e instanceof ApiError) {
    const { status, code, rule } = e;
    // A code this build doesn't know may be an older server's whole sentence.
    if (!isErrorCode(code)) return { kind: "api", rawMessage: "ApiError", status };
    return { kind: "api", rawMessage: ERROR_MESSAGES[code], status, code, ...(rule && { rule }) };
  }
  if (e instanceof TimedOut) return { kind: "timeout", rawMessage: "TimedOut" };
  if (!(e instanceof Error)) return { kind: "unexpected", rawMessage: typeof e };
  const stack = framesOf(e);
  return { kind: "unexpected", rawMessage: e.name, ...(stack && { stack }) };
}

const AGAIN_MS = 60_000;
const lastAt = new Map<string, number>();

/**
 * Records a failure. Being offline or signed out is a state the app shows, not an error. The same
 * failure is recorded once a minute at most: a poll that keeps failing would bury the rest.
 */
export function logError(e: unknown, action: LoggedAction, shown: boolean) {
  if (e instanceof Offline || e instanceof Unauthorized) return;
  const what = { ...describe(e), action, shown };
  const key = JSON.stringify(what);
  // Not the device's clock: set back, it would hide the failure until it caught up.
  const now = performance.now();
  if (now - (lastAt.get(key) ?? -Infinity) < AGAIN_MS) return;
  lastAt.set(key, now);
  // Apart from `what`: each request has its own, which would make every failure a new one.
  const requestId = e instanceof ApiError ? e.requestId : undefined;
  const event: LoggedError = {
    ...what,
    ...(requestId && { requestId }),
    timestamp: new Date().toISOString(),
  };
  console.error(event);
  listeners.forEach((fn) => fn(event));
}
