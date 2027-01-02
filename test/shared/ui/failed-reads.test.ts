import { describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";

import {
  CancelledError,
  QueryCache,
  QueryClient,
  QueryObserver,
  skipToken,
} from "@tanstack/react-query";
import { pwaFiles } from "@test/pwa-files";
import { freshHour } from "@test/shared/ui/fresh-hour";
import { settled } from "@test/shared/ui/settled";

globalThis.location ??= { origin: "http://pad.test" } as Location;

const { ApiError, Offline, reportableId, TimedOut, Unauthorized } =
  await import("@/shared/ui/helpers/api-error");
const { failedReads, firstFailure, forgetRead, readAnswered, readFailed, retryReads, watchReads } =
  await import("@/shared/ui/helpers/failed-reads");
const { keys } = await import("@/app/ui/helpers/queries");

type Keys = typeof keys;
type KeyFnName = {
  [K in keyof Keys]: Keys[K] extends (...args: never[]) => unknown ? K : never;
}[keyof Keys];
type KeyPair = readonly [skipped: readonly unknown[], active: readonly unknown[]];

/**
 * Exhaustive map of every function key builder in `src/app/ui/helpers/queries.ts`.
 * Adding a new key function to `keys` fails TypeScript until it is classified here:
 * - `[skipped, active]` proves a `null` skipped key never collides with an active key.
 * - `null` marks a key builder that is never called with `skipToken` (always has valid args).
 */
const KEY_CASES: Record<KeyFnName, KeyPair | null> = {
  list: null,
  count: [keys.count(null, null, false), keys.count("", null, false)],
  totals: [keys.totals(null, null, [], null, null), keys.totals("", null, [], null, null)],
  propertyHistory: null,
  authorization: null,
  named: [keys.named(null), keys.named("")],
  note: [keys.note(null), keys.note("")],
  children: null,
  backlinks: [keys.backlinks(null), keys.backlinks("")],
  links: [keys.links(null), keys.links("")],
  pageChoices: [keys.pageChoices(null), keys.pageChoices("")],
  linkChoices: [keys.linkChoices(null), keys.linkChoices("")],
  noteLinkSearch: null,
  title: [keys.title(null), keys.title("")],
  path: [keys.path(null, null), keys.path("", "")],
  revisions: null,
  diff: [keys.diff("n1", null, null), keys.diff("n1", -1, "")],
  revision: [keys.revision("n1", null, null), keys.revision("n1", -1, "")],
  change: null,
  sharePreview: null,
  shared: null,
  docs: null,
  docsPage: null,
  componentPreviews: null,
  playground: null,
};

/**
 * Flags `useQuery({ ... })` / `queryOptions({ ... })` blocks that pass `skipToken` alongside a
 * sentinel fallback (`?? ""`, `?? -1`, `?? 0`, etc.), a bare static `keys.<name>` key, or a key
 * function classified as `null` in `KEY_CASES`.
 */
function findUnsafeSkipTokens(source: string): string[] {
  const problems: string[] = [];
  const callRe = /\b(?:useQuery|queryOptions)\(\s*\{/g;
  for (let match = callRe.exec(source); match !== null; match = callRe.exec(source)) {
    const start = match.index + match[0].length - 1;
    let depth = 0;
    let end = start;
    for (; end < source.length; end++) {
      if (source[end] === "{") depth++;
      else if (source[end] === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    const block = source.slice(start, end + 1);
    if (!/\bskipToken\b/.test(block)) continue;
    const keyMatch = /queryKey\s*:\s*/.exec(block);
    if (!keyMatch) continue;
    let keyEnd = keyMatch.index + keyMatch[0].length;
    let paren = 0;
    let bracket = 0;
    for (; keyEnd < block.length; keyEnd++) {
      const ch = block[keyEnd];
      if (ch === "(") paren++;
      else if (ch === ")") paren--;
      else if (ch === "[") bracket++;
      else if (ch === "]") bracket--;
      else if ((ch === "," || ch === "}") && paren === 0 && bracket === 0) break;
    }
    const keyExpr = block.slice(keyMatch.index + keyMatch[0].length, keyEnd).trim();
    if (/(?:\?\?|\|\|)\s*(?:""|''|-?\d+\b)/.test(keyExpr)) {
      problems.push(`sentinel fallback in queryKey with skipToken: ${keyExpr}`);
    } else if (/^keys\.\w+$/.test(keyExpr)) {
      problems.push(`bare static queryKey with skipToken (use enabled instead): ${keyExpr}`);
    } else {
      const fnMatch = /^keys\.(\w+)\(/.exec(keyExpr);
      const name = fnMatch?.[1];
      if (name && Object.hasOwn(KEY_CASES, name) && KEY_CASES[name as KeyFnName] === null) {
        problems.push(
          `keys.${name} is marked null in KEY_CASES but used with skipToken; add a [skipped, active] pair`,
        );
      }
    }
  }
  return problems;
}

describe("skipToken query key isolation", () => {
  test("every nullable key builder stays distinct from empty-string or zero-like active keys", () => {
    const names = Object.keys(keys).filter(
      (k) => typeof keys[k as keyof Keys] === "function",
    ) as KeyFnName[];
    expect(new Set(names)).toEqual(new Set(Object.keys(KEY_CASES) as KeyFnName[]));

    for (const [name, pair] of Object.entries(KEY_CASES)) {
      if (!pair) continue;
      const [skipped, active] = pair;
      expect(skipped, `keys.${name} skipped key collided with active key`).not.toEqual(active);
    }
  });

  test("no hook uses skipToken with a sentinel fallback or bare static key", () => {
    const violations: string[] = [];
    for (const file of pwaFiles()) {
      const problems = findUnsafeSkipTokens(readFileSync(file, "utf8"));
      for (const problem of problems) violations.push(`${file}: ${problem}`);
    }
    expect(violations).toEqual([]);
  });

  test("active and skipped observers across all nullable keys never trigger Missing queryFn on invalidate", async () => {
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

    const stops: (() => void)[] = [];
    let fetches = 0;
    try {
      for (const pair of Object.values(KEY_CASES)) {
        if (!pair) continue;
        const [skippedKey, activeKey] = pair;
        const active = new QueryObserver(client, {
          queryKey: activeKey,
          queryFn: () => Promise.resolve(++fetches),
        });
        const skipped = new QueryObserver(client, {
          queryKey: skippedKey,
          queryFn: skipToken,
        });
        stops.push(
          active.subscribe(() => {}),
          skipped.subscribe(() => {}),
        );
      }

      await client.invalidateQueries({ queryKey: keys.all });
      expect(errors).toEqual([]);
      expect(failedReads.get()).toBe(false);
      expect(fetches).toBeGreaterThanOrEqual(
        Object.values(KEY_CASES).filter((p) => p !== null).length,
      );
    } finally {
      for (const stop of stops) stop();
      unwatch();
      client.clear();
    }
  });

  test("scanner catches sentinel fallbacks and bare static keys while allowing null keys", () => {
    expect(
      findUnsafeSkipTokens(`useQuery({ queryKey: keys.foo(x ?? ""), queryFn: x ? f : skipToken })`),
    ).toHaveLength(1);
    expect(
      findUnsafeSkipTokens(
        `useQuery({ queryKey: keys.diff(id, rev?.id ?? -1, rev?.at ?? ""), queryFn: rev ? f : skipToken })`,
      ),
    ).toHaveLength(1);
    expect(
      findUnsafeSkipTokens(`useQuery({ queryKey: keys.activity, queryFn: on ? f : skipToken })`),
    ).toHaveLength(1);
    expect(
      findUnsafeSkipTokens(
        `useQuery({ queryKey: keys.revisions(id), queryFn: id ? f : skipToken })`,
      ),
    ).toHaveLength(1);
    expect(
      findUnsafeSkipTokens(
        `useQuery({ queryKey: keys.count(q), queryFn: q === null ? skipToken : f })`,
      ),
    ).toEqual([]);
    expect(
      findUnsafeSkipTokens(`useQuery({ queryKey: keys.activity, queryFn: f, enabled: on })`),
    ).toEqual([]);
  });
});

describe("failedReads classification", () => {
  test("the notice keeps the id of the first failure while it lasts", () => {
    const client = new QueryClient();
    const unwatch = watchReads(client);
    const query = client.getQueryCache().build<unknown, unknown>(client, {
      queryKey: ["failed-reads-id"],
      queryFn: () => Promise.resolve(1),
    });
    const failure = (id: string) => new ApiError(500, "internal", "Boom", {}, id);
    try {
      readFailed(query, failure("req-1"));
      readFailed(query, failure("req-2"));
      expect(reportableId(firstFailure.get())).toBe("req-1");
      forgetRead(query);
      expect(firstFailure.get()).toBeUndefined();
    } finally {
      unwatch();
    }
  });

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
      forgetRead(dummy);

      // A proxy's own page, with no code of the API's: the read wasn't answered.
      readFailed(dummy, new ApiError(403, undefined, ""));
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

describe("readAnswered", () => {
  test("asks again for what failed every 15 seconds, though the device's clock was set back", async () => {
    const start = freshHour();
    setSystemTime(start);
    const steady = spyOn(performance, "now").mockReturnValue(start.getTime());
    const client = new QueryClient();
    const refetch = spyOn(client, "refetchQueries").mockResolvedValue();
    const unwatch = watchReads(client);
    const read = (name: string) =>
      client.getQueryCache().build<unknown, unknown>(client, { queryKey: [name] });
    const broken = read("broken");
    const answered = async () => {
      readAnswered(read("answered"));
      // The retry under way ends before the next answer.
      await Bun.sleep(0);
    };
    try {
      readFailed(broken, new ApiError(500, "internal", "Boom"));
      await answered();
      await answered();
      expect(refetch).toHaveBeenCalledTimes(1);

      setSystemTime(new Date(start.getTime() - 3_600_000));
      steady.mockReturnValue(start.getTime() + 15_000);
      await answered();
      expect(refetch).toHaveBeenCalledTimes(2);
    } finally {
      forgetRead(broken);
      unwatch();
      steady.mockRestore();
      setSystemTime();
    }
  });
});

describe("a read that waited in vain with nothing to show", () => {
  const LATE = new TimedOut();
  const NEVER = Symbol("never answered");

  /** Each try of a read ends as the next of `tries` says; `shown` is whether a screen waits for it. */
  async function tried(
    tries: readonly unknown[],
    check: (asked: () => number) => unknown,
    { shown = true, retryDelay = 0 } = {},
  ) {
    const client = new QueryClient({
      queryCache: new QueryCache({
        onError: (e, query) => void (e instanceof CancelledError || readFailed(query, e)),
        onSuccess: (_data, query) => readAnswered(query),
      }),
    });
    const unwatch = watchReads(client);
    let asked = 0;
    const options = {
      queryKey: ["waited"],
      queryFn: () => {
        const end = tries[asked++];
        if (end === NEVER) return new Promise<never>(() => {});
        return end instanceof Error ? Promise.reject(end) : Promise.resolve(end);
      },
      retry: tries.length - 1,
      retryDelay,
    };
    const stop = shown ? new QueryObserver(client, options).subscribe(() => {}) : undefined;
    if (!shown) void client.query(options).catch(() => {});
    try {
      await settled(tries.length);
      await check(() => asked);
    } finally {
      stop?.();
      unwatch();
      client.clear();
      failedReads.set(false);
    }
  }
  const told = (is: boolean) => () => expect(failedReads.get()).toBe(is);
  const waiting = { retryDelay: 60_000 };

  test("is told then, while it is still tried, unless the device slept", async () => {
    await tried([LATE, NEVER], told(true), waiting);
    await tried([new TimedOut(true), NEVER], told(false), waiting);
  });

  test("is told only at its last try when no screen waits for it", async () => {
    await tried([LATE, NEVER], told(false), { ...waiting, shown: false });
    await tried([LATE, LATE], told(true), { shown: false });
  });

  test("is asked anew by the notice's button, not once the try under way ends", () =>
    tried([LATE, NEVER, 1], async (asked) => {
      expect({ told: failedReads.get(), asked: asked() }).toEqual({ told: true, asked: 2 });
      await Promise.race([retryReads(), Bun.sleep(100)]);
      expect({ told: failedReads.get(), asked: asked() }).toEqual({ told: false, asked: 3 });
    }));

  test("isn't told any more once the server refuses it", () =>
    tried([LATE, new ApiError(404, "noteNotFound", "Gone")], told(false)));

  test("isn't told any more once the device is offline, which says so itself", () =>
    tried([LATE, new Offline()], told(false)));

  test("is told with the id of the failure that comes after", () => {
    const failure = new ApiError(500, "internal", "Boom", {}, "req-1");
    return tried([LATE, failure], () => expect(firstFailure.get()).toBe(failure));
  });
});
