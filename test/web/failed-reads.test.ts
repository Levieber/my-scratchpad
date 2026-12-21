import { describe, expect, test } from "bun:test";

import { QueryCache, QueryClient, QueryObserver, skipToken } from "@tanstack/react-query";

globalThis.location ??= { origin: "http://pad.test" } as Location;

const { ApiError, Offline, Unauthorized } = await import("@/web/lib/api-error");
const { failedReads, forgetRead, readAnswered, readFailed, watchReads } =
  await import("@/web/lib/failed-reads");
const { keys } = await import("@/web/lib/queries");

describe("skipToken query key isolation", () => {
  test("nullable keys never collide with empty-string or zero-like active keys", () => {
    expect(keys.count(null, null)).not.toEqual(keys.count("", null));
    expect(keys.pageChoices(null)).not.toEqual(keys.pageChoices(""));
    expect(keys.linkChoices(null)).not.toEqual(keys.linkChoices(""));
    expect(keys.title(null)).not.toEqual(keys.title(""));
    expect(keys.backlinks(null)).not.toEqual(keys.backlinks(""));
    expect(keys.links(null)).not.toEqual(keys.links(""));
    expect(keys.note(null)).not.toEqual(keys.note(""));
    expect(keys.path(null, null)).not.toEqual(keys.path("", ""));
    expect(keys.diff("n1", null, null)).not.toEqual(keys.diff("n1", -1, ""));
    expect(keys.revision("n1", null, null)).not.toEqual(keys.revision("n1", -1, ""));
    expect(keys.totals(null, null, [], null, null)).not.toEqual(
      keys.totals("", null, [], null, null),
    );
  });

  test("an active count query and a skipped count query do not trigger Missing queryFn on invalidate", async () => {
    const errors: unknown[] = [];
    const client = new QueryClient({
      queryCache: new QueryCache({
        onError: (e, query) => {
          errors.push(e);
          readFailed(query, e);
        },
        onSuccess: (_data, query) => readAnswered(query),
      }),
    });
    const unwatch = watchReads(client);

    let fetches = 0;
    const active = new QueryObserver(client, {
      queryKey: keys.count("", null, false),
      queryFn: () => Promise.resolve({ count: ++fetches }),
    });
    const skipped = new QueryObserver(client, {
      queryKey: keys.count(null, null, false),
      queryFn: skipToken,
    });

    const stopActive = active.subscribe(() => {});
    const stopSkipped = skipped.subscribe(() => {});
    try {
      await client.invalidateQueries({ queryKey: keys.notes });
      expect(errors).toEqual([]);
      expect(failedReads.get()).toBe(false);
      expect(fetches).toBeGreaterThanOrEqual(1);
    } finally {
      stopActive();
      stopSkipped();
      unwatch();
      client.clear();
    }
  });
});

describe("failedReads classification", () => {
  test("ignores offline, unauthorized, and 4xx errors; reports 5xx and unexpected errors", () => {
    const client = new QueryClient();
    const unwatch = watchReads(client);
    const dummy = client.getQueryCache().build<unknown, unknown>(client, {
      queryKey: ["failed-reads-test"],
      queryFn: () => Promise.resolve(1),
    });
    try {
      readFailed(dummy, new Offline("offline"));
      expect(failedReads.get()).toBe(false);

      readFailed(dummy, new ApiError(404, "noteNotFound", "Not found"));
      expect(failedReads.get()).toBe(false);

      readFailed(dummy, new ApiError(500, "internal", "Boom"));
      expect(failedReads.get()).toBe(true);

      readFailed(dummy, new Unauthorized("gone"));
      expect(failedReads.get()).toBe(false);

      readFailed(dummy, new Error("unexpected"));
      expect(failedReads.get()).toBe(true);

      forgetRead(dummy);
      expect(failedReads.get()).toBe(false);
    } finally {
      unwatch();
      client.clear();
    }
  });
});
