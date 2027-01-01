import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";

import { QueryObserver } from "@tanstack/react-query";
import { freshHour } from "@test/shared/ui/fresh-hour";

import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import { ApiError } from "@/shared/ui/helpers/api-error";
import { type LoggedError, onErrorEvent } from "@/shared/ui/helpers/error-log";
import { failedReads } from "@/shared/ui/helpers/failed-reads";

// The cache is keyed by the browser's origin.
globalThis.location ??= { origin: "http://pad.test" } as Location;
const { keys, queryClient, settle } = await import("@/app/ui/helpers/queries");

const KEY = keys.list("", 50);
const DOWN = new ApiError(500, "internal", "boom");

const DELETED: Outcome = {
  sent: { op: "delete", id: "other", seq: 1 },
  note: null,
  merged: false,
  conflict: false,
};

let steady: ReturnType<typeof spyOn<Performance, "now">>;
// Each test starts long after the one before, whose failures would else count as repeats.
beforeEach(() => {
  steady = spyOn(performance, "now").mockReturnValue(freshHour().getTime());
});
afterEach(() => {
  steady.mockRestore();
  queryClient.clear();
});

/** What `body` has logged, and whether a read is told as failed after it. */
async function told(body: () => Promise<unknown>) {
  const heard: LoggedError[] = [];
  const stop = onErrorEvent((event) => heard.push(event));
  const printed = spyOn(console, "error").mockImplementation(() => {});
  try {
    await body();
    return { logged: heard.map((e) => e.code), failed: failedReads.get() };
  } finally {
    stop();
    printed.mockRestore();
  }
}

const broken = () => Promise.reject(DOWN);
const reading = (queryFn: () => Promise<unknown>, retryDelay = 0) =>
  queryClient.query({ queryKey: KEY, queryFn, retryDelay }).catch(() => {});

/** The server fails the list, and a write lands before it is asked again. */
async function failsThenDropped() {
  const read = reading(broken, 60_000);
  while (!queryClient.getQueryState(KEY)?.fetchFailureCount) await Bun.sleep(0);
  settle(DELETED);
  await read;
}

describe("a read of the list", () => {
  test("dropped because a write landed isn't a failure: the app asks again by itself", async () => {
    const never = () => new Promise<never>(() => {});
    const dropped = () => {
      const read = reading(never);
      settle(DELETED);
      return read;
    };
    expect(await told(dropped)).toEqual({ logged: [], failed: false });
  });

  test("dropped with nothing to show yet is asked again at once, and one with content isn't", async () => {
    const asked = { empty: 0, shown: 0 };
    const shownKey = keys.list("shown", 50);
    queryClient.setQueryData(shownKey, []);
    const never = () => new Promise<never>(() => {});
    const observers = [
      new QueryObserver(queryClient, {
        queryKey: KEY,
        queryFn: () => (++asked.empty === 1 ? never() : Promise.resolve([])),
      }),
      new QueryObserver(queryClient, {
        queryKey: shownKey,
        queryFn: () => (++asked.shown, never()),
      }),
    ];
    const stops = observers.map((observer) => observer.subscribe(() => {}));
    try {
      expect(asked).toEqual({ empty: 1, shown: 1 });
      settle(DELETED);
      await Bun.sleep(0);
      expect(asked).toEqual({ empty: 2, shown: 1 });
      expect(queryClient.getQueryData(KEY)).toEqual([]);
    } finally {
      stops.forEach((stop) => stop());
    }
  });

  test("that the server doesn't answer is logged, and told on the screen", async () => {
    expect(await told(() => reading(broken))).toEqual({ logged: ["internal"], failed: true });
  });

  test("that fails each time it is asked is told, however often a write drops it", async () => {
    await failsThenDropped();
    expect(await told(failsThenDropped)).toEqual({ logged: [], failed: false });
    expect(await told(failsThenDropped)).toEqual({ logged: ["internal"], failed: true });
  });

  test("starts its count again once the server answers", async () => {
    await failsThenDropped();
    await failsThenDropped();
    await reading(() => Promise.resolve([]));
    expect(await told(failsThenDropped)).toEqual({ logged: [], failed: false });
  });
});
