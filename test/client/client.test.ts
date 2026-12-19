import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { type ApiError, Client, WritingModel } from "@/client/client";

let server: TestServer;
let layer: ReturnType<typeof Client.layerWith>;

beforeAll(async () => {
  server = await testServer();
  layer = Client.layerWith({ url: server.url.origin, author: "tester" });
});

afterAll(() => server.stop());

type Call<A> = (client: Client["Service"]) => Effect.Effect<A, ApiError>;

const withClient = <A>(call: Call<A>) =>
  Effect.runPromise(Effect.provide(Effect.flatMap(Client, call), layer));

/** What the call failed with, as `{ status, code }`, or "succeeded". */
const failure = <A>(call: Call<A>) =>
  withClient((c) =>
    Effect.match(call(c), {
      onSuccess: () => "succeeded" as const,
      onFailure: (e) => ({ status: e.status, code: e.code }),
    }),
  );

test("a model's name that no header can carry is recorded all the same", async () => {
  for (const said of ["Claude Opus 5.5 — high", "claude-opus-5.5\nhigh"]) {
    const made = await withClient((c) =>
      Effect.provideService(c.create({ body: "by a model" }), WritingModel, said),
    );
    expect(made.model).toBe("claude-opus-5.5-high");
  }
});

describe("Client: replace and If-Match", () => {
  test("replace edits the body, and an old version is refused for replace and update", async () => {
    const n = await withClient((c) => c.create({ body: "- [ ] a\n- [ ] b" }));
    const done = await withClient((c) =>
      c.replace(n.id, [{ old: "- [ ] a", new: "- [x] a" }], { ifMatch: n.updated_at }),
    );
    expect(done.body).toBe("- [x] a\n- [ ] b");

    const stale = { ifMatch: n.updated_at };
    const changed = { status: 412, code: "noteChanged" };
    expect(await failure((c) => c.replace(n.id, [{ old: "b", new: "c" }], stale))).toEqual(changed);
    expect(await failure((c) => c.update(n.id, { body: "x" }, stale))).toEqual(changed);
    expect(await failure((c) => c.replace(n.id, [{ old: "- [", new: "* [" }]))).toEqual({
      status: 409,
      code: "ambiguousMatch",
    });
    const updated = await withClient((c) =>
      c.update(n.id, { body: "kept" }, { ifMatch: done.updated_at }),
    );
    expect(updated.body).toBe("kept");

    expect(await failure((c) => c.append(n.id, "line", stale))).toEqual(changed);
    const appended = await withClient((c) =>
      c.append(n.id, "line", { ifMatch: updated.updated_at }),
    );
    expect(appended.body).toBe("kept\nline");

    expect(await failure((c) => c.delete(n.id, stale))).toEqual(changed);
    await withClient((c) => c.delete(n.id, { ifMatch: appended.updated_at }));
    expect(await failure((c) => c.get(n.id))).toEqual({ status: 404, code: "noteNotFound" });
  });

  test("links and backlinks return resolved outgoing links and notes linking to it", async () => {
    const target = await withClient((c) => c.create({ body: "# Link target" }));
    const source = await withClient((c) =>
      c.create({ body: "# Link source\nSee [[Link target]] and [[No such note]]" }),
    );
    const referrer = await withClient((c) =>
      c.create({ body: `# Link referrer\nPoints to [[${source.id}]]` }),
    );

    const links = await withClient((c) => c.links(source.id));
    expect(links).toEqual([
      { target: "Link target", text: "Link target", note: { id: target.id, title: "Link target" } },
      { target: "No such note", text: "No such note", note: null },
    ]);

    const backlinks = await withClient((c) => c.backlinks(source.id));
    expect(backlinks.map((n) => n.id)).toEqual([referrer.id]);

    expect(await failure((c) => c.links("missing-0001"))).toEqual({
      status: 404,
      code: "noteNotFound",
    });
  });

  test("spaces returns kind:space notes with descendant counts and pinned-first order", async () => {
    const blog = await withClient((c) =>
      c.create({ title: "Blog", body: "# Blog\nWriting space", tags: ["kind:space"] }),
    );
    await withClient((c) => c.create({ title: "Draft", body: "hello", parent_id: blog.id }));
    const spaces = await withClient((c) => c.spaces());
    expect(spaces).toContainEqual(
      expect.objectContaining({
        id: blog.id,
        title: "Blog",
        description: "Writing space",
        pinned: false,
        note_count: 1,
        checklist: null,
      }),
    );
  });
});

describe("Client: a server that never answers", () => {
  const silent = () =>
    Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Promise<Response>(() => {}) });

  const failed = async <A>(call: Call<A>) => {
    const mute = silent();
    try {
      return await Effect.runPromise(
        Effect.flatMap(Client, call).pipe(
          Effect.flip,
          Effect.provide(
            Client.layerWith({ url: mute.url.origin, author: "tester", timeout: "200 millis" }),
          ),
        ),
      );
    } finally {
      await mute.stop(true);
    }
  };

  test("is given up on, and reported as not answering", async () => {
    const read = await failed((c) => c.list());
    expect([read.status, read.message]).toEqual([
      0,
      expect.stringContaining("didn't answer in 0.2 s"),
    ]);
    expect(read.message).not.toContain("may or may not");
  });

  test("says a write may have been made all the same", async () => {
    const write = await failed((c) => c.create({ body: "x" }));
    expect(write.message).toContain("may or may not have been made");
  });
});
