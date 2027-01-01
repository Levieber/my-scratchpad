import { afterEach, describe, expect, spyOn, test } from "bun:test";

import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import { type LoggedError, onErrorEvent } from "@/shared/ui/helpers/error-log";
import { failedReads } from "@/shared/ui/helpers/failed-reads";

// The cache is keyed by the browser's origin.
globalThis.location ??= { origin: "http://pad.test" } as Location;
const { keys, queryClient, settle } = await import("@/app/ui/helpers/queries");

const DELETED: Outcome = {
  sent: { op: "delete", id: "other", seq: 1 },
  note: null,
  merged: false,
  conflict: false,
};

afterEach(() => queryClient.clear());

/** What reading the list logs and marks as failed, when `during` happens before it is answered. */
async function readingList(read: () => Promise<never>, during = () => {}) {
  const heard: LoggedError[] = [];
  const stop = onErrorEvent((event) => heard.push(event));
  const printed = spyOn(console, "error").mockImplementation(() => {});
  try {
    const reading = queryClient
      .query({ queryKey: keys.list("", 50), queryFn: read, retryDelay: 0 })
      .catch(() => {});
    during();
    await reading;
    return { logged: heard.map((e) => e.action), failed: failedReads.get() };
  } finally {
    stop();
    printed.mockRestore();
  }
}

describe("a read of the list", () => {
  test("dropped because a write landed isn't a failure: the app asks again by itself", async () => {
    const never = () => new Promise<never>(() => {});
    expect(await readingList(never, () => settle(DELETED))).toEqual({ logged: [], failed: false });
  });

  test("that the server doesn't answer is logged, and told on the screen", async () => {
    const broken = () => Promise.reject(new Error("boom"));
    expect(await readingList(broken)).toEqual({ logged: ["read"], failed: true });
  });
});
