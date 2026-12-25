import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { ROOT } from "@test/support";

// The service worker's fetch handler, run on a stand-in for the worker's scope: what it takes over
// (and so caches) and what it leaves to the network.
const source = await Bun.file(join(ROOT, "public/sw.js")).text();

function worker(asked: unknown[][] = []) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const scope = {
    addEventListener: (type: string, fn: (event: unknown) => void) => void (listeners[type] = fn),
    skipWaiting: () => {},
    clients: { claim: () => {} },
  };
  runInNewContext(source, {
    self: scope,
    caches: {
      open: () => Promise.resolve({ put: () => {} }),
      match: () => Promise.resolve(undefined),
    },
    location: new URL("http://pad.test"),
    // The network never answers: only whether the worker took the request is asked.
    fetch: (...args: unknown[]) => {
      asked.push(args);
      return new Promise(() => {});
    },
    URL,
    Headers,
    Response,
  });
  /** Whether the worker answered a request of its own accord, rather than leaving it alone. */
  return (path: string, method = "GET", destination = "") => {
    let taken = false;
    listeners["fetch"]?.({
      request: { method, url: `http://pad.test${path}`, mode: "cors", destination },
      respondWith: () => void (taken = true),
    });
    return taken;
  };
}

describe("service worker", () => {
  const takes = worker();

  test("serves the notes and the rest of the API from its cache when offline", () => {
    expect(takes("/api/notes?limit=50")).toBe(true);
    expect(takes("/api/import")).toBe(true);
  });

  test("leaves an export to the network: it is a copy of every note, not something to keep or replay", () => {
    expect(takes("/api/export")).toBe(false);
    expect(takes("/api/export?q=zebra&history=false")).toBe(false);
  });

  test("keeps the images notes show, but no file an export reads, which would be all of them", () => {
    expect(takes("/api/files/file-0001", "GET", "image")).toBe(true);
    expect(takes("/api/files/file-0001")).toBe(false);
    expect(takes("/api/files/file-0001", "GET", "document")).toBe(false);
    expect(takes("/api/files")).toBe(true);
  });

  test("leaves a shared note to the network: a copy kept would outlive its link", () => {
    expect(takes(`/api/shared/${"a".repeat(43)}`)).toBe(false);
    expect(takes("/api/shared/note")).toBe(false);
    expect(takes("/api/shares")).toBe(true);
  });

  test("leaves a shared note's page to the network: kept, it would name that note as the app offline", () => {
    expect([takes("/s"), takes(`/s/${"a".repeat(43)}`)]).toEqual([false, false]);
    expect(takes("/shared")).toBe(true);
  });

  test("leaves a link's preview to the network: its address is the same for every invite or reset", () => {
    expect(takes("/api/invites/preview")).toBe(false);
    expect(takes("/api/password-resets/preview")).toBe(false);
  });

  test("leaves the health check to the network: a cached build would pass for the server's", () => {
    expect(takes("/api/health")).toBe(false);
  });

  test("asks the server for the manifest each time, past a copy the browser may take for fresh", () => {
    const asked: unknown[][] = [];
    worker(asked)("/manifest.webmanifest");
    expect(asked).toEqual([["http://pad.test/manifest.webmanifest", { cache: "reload" }]]);
  });

  test("takes what another app shares, which a page not open yet can't", () => {
    expect(takes("/share-target", "POST")).toBe(true);
    expect(takes("/api/files", "POST")).toBe(false);
  });

  test("leaves writes alone", () => {
    expect(takes("/api/import", "POST")).toBe(false);
  });
});

describe("the images it keeps", () => {
  /** A worker with a cache in memory; `show` answers as an `<img>` asking for `path`. */
  function images(answer: () => Response) {
    const kept = new Map<string, Response>();
    let asked = 0;
    let caching: Promise<unknown> = Promise.resolve();
    let respond: (event: unknown) => void = () => {};
    runInNewContext(source, {
      self: {
        addEventListener: (type: string, fn: typeof respond) => type === "fetch" && (respond = fn),
      },
      caches: {
        open: async () => ({
          put: async ({ url }: Request, res: Response) => void kept.set(url, res),
          keys: async () => [...kept.keys()].map((url) => ({ url })),
          delete: async ({ url }: Request) => kept.delete(url),
        }),
        match: async ({ url }: Request) => kept.get(url)?.clone(),
      },
      location: new URL("http://pad.test"),
      fetch: async () => {
        asked++;
        return answer();
      },
      URL,
      Headers,
      Response,
    });
    const show = async (path: string) => {
      let res: Promise<Response> | undefined;
      respond({
        request: { method: "GET", url: `http://pad.test${path}`, destination: "image" },
        respondWith: (r: Promise<Response>) => void (res = r),
        waitUntil: (work: Promise<unknown>) => void (caching = work),
      });
      const status = (await res)?.status;
      await caching;
      return status;
    };
    return { kept, show, asked: () => asked };
  }

  test("one seen isn't asked for again, and the oldest goes once there are too many", async () => {
    const { kept, show, asked } = images(() => new Response("image"));
    await show("/api/files/file-0000");
    await show("/api/files/file-0000");
    expect(asked()).toBe(1);
    for (let i = 1; i <= 100; i++) await show(`/api/files/file-${String(i).padStart(4, "0")}`);
    expect(kept.size).toBe(100);
    expect(kept.has("http://pad.test/api/files/file-0000")).toBe(false);
    expect(kept.has("http://pad.test/api/files/file-0100")).toBe(true);
  });

  test("a refusal isn't kept: the file may still be on its way", async () => {
    const { kept, show } = images(() => new Response("", { status: 404 }));
    expect(await show("/api/files/file-0001")).toBe(404);
    expect(kept.size).toBe(0);
  });
});
