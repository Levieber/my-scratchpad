import { afterEach, describe, expect, test } from "bun:test";

import { forgetCached, keptNoteIds, readCached } from "@/modules/offline/ui/helpers/offline-cache";

const original = globalThis.caches;

afterEach(() => {
  Object.defineProperty(globalThis, "caches", { value: original, configurable: true });
});

function withCaches(entries: Record<string, Response>) {
  const store = new Map(Object.entries(entries));
  const cache = {
    keys: async () => [...store.keys()].map((url) => new Request(url)),
    delete: async (req: Request) => store.delete(req.url),
  };
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      keys: async () => ["scratchpad-v4"],
      open: async () => cache,
      match: async (path: string) => store.get(`http://pad.test${path}`),
    },
  });
  return store;
}

describe("offline cache", () => {
  test("reads a cached JSON answer by path", async () => {
    withCaches({
      "http://pad.test/api/notes?limit=50": Response.json([{ id: "1", title: "Cached" }]),
    });
    expect(await readCached("/api/notes?limit=50")).toEqual([{ id: "1", title: "Cached" }]);
    expect(await readCached("/api/missing")).toBeUndefined();
  });

  test("ignores non-OK or non-JSON cached entries", async () => {
    withCaches({
      "http://pad.test/api/fail": new Response("nope", { status: 503 }),
      "http://pad.test/api/bad": new Response("not-json", { status: 200 }),
    });
    expect(await readCached("/api/fail")).toBeUndefined();
    expect(await readCached("/api/bad")).toBeUndefined();
  });

  test("forgets cached API entries while keeping non-API assets", async () => {
    const store = withCaches({
      "http://pad.test/api/notes?limit=50": Response.json([]),
      "http://pad.test/chunk-abc.js": new Response("js"),
    });
    await forgetCached();
    expect([...store.keys()]).toEqual(["http://pad.test/chunk-abc.js"]);
  });

  test("the notes kept are those read whole, not answers about notes", async () => {
    const id = "01a2d6a1-4dfb-7108-981d-3efe09ed8e3b";
    withCaches({
      [`http://pad.test/api/notes/${id}`]: Response.json({}),
      [`http://pad.test/api/notes/${id.replace("01", "02")}/links`]: Response.json([]),
      "http://pad.test/api/notes/count?q=jam": Response.json({}),
      "http://pad.test/api/notes/named?name=jam": Response.json({}),
      "http://pad.test/api/notes?limit=50": Response.json([]),
    });
    expect([...(await keptNoteIds())]).toEqual([id]);
  });
});
