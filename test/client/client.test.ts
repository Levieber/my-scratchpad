import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { ApiError, Client, ifMatchHeader } from "@/client/client";

let server: TestServer;
let run: <A, E>(effect: Effect.Effect<A, E, Client>) => Promise<A>;

beforeAll(async () => {
  server = await testServer();
  const layer = Client.layerWith({ url: server.url.origin, author: "tester" });
  run = (effect) => Effect.runPromise(Effect.provide(effect, layer));
});

afterAll(() => server.stop());

/** What the effect failed with, as `{ status, code }`, or "succeeded". */
const failure = <A>(effect: Effect.Effect<A, ApiError, Client>) =>
  run(
    Effect.match(effect, {
      onSuccess: () => "succeeded" as const,
      onFailure: (e) => ({ status: e.status, code: e.code }),
    }),
  );

describe("ifMatchHeader", () => {
  test("quotes a bare updated_at and leaves an entity tag as it is", () => {
    expect(ifMatchHeader("2026-12-06T15:35:35.464Z")).toBe('"2026-12-06T15:35:35.464Z"');
    for (const tag of ['"2026-12-06T15:35:35.464Z"', 'W/"x"', "*"])
      expect(ifMatchHeader(tag)).toBe(tag);
  });
});

describe("Client: replace and If-Match", () => {
  test("replace edits the body, and an old version is refused for replace and update", async () => {
    const n = await run(Effect.flatMap(Client, (c) => c.create({ body: "- [ ] a\n- [ ] b" })));
    const done = await run(
      Effect.flatMap(Client, (c) =>
        c.replace(n.id, [{ old: "- [ ] a", new: "- [x] a" }], { ifMatch: n.updated_at }),
      ),
    );
    expect(done.body).toBe("- [x] a\n- [ ] b");

    const stale = { ifMatch: n.updated_at };
    expect(
      await failure(
        Effect.flatMap(Client, (c) => c.replace(n.id, [{ old: "b", new: "c" }], stale)),
      ),
    ).toEqual({ status: 412, code: "noteChanged" });
    expect(
      await failure(Effect.flatMap(Client, (c) => c.update(n.id, { body: "x" }, stale))),
    ).toEqual({ status: 412, code: "noteChanged" });
    expect(
      await failure(Effect.flatMap(Client, (c) => c.replace(n.id, [{ old: "- [", new: "* [" }]))),
    ).toEqual({ status: 409, code: "ambiguousMatch" });
    const updated = await run(
      Effect.flatMap(Client, (c) => c.update(n.id, { body: "kept" }, { ifMatch: done.updated_at })),
    );
    expect(updated.body).toBe("kept");
  });
});
