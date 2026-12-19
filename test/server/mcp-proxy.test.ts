// The API hands the remote MCP server's paths to it, so a connector has one origin.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { testServer, type TestServer } from "@test/support";

let upstream: ReturnType<typeof Bun.serve>;
let server: TestServer;
let lonely: TestServer;
const seen: { method: string; path: string; cookie: string | null; body: string }[] = [];

beforeAll(async () => {
  upstream = Bun.serve({
    port: 0,
    fetch: async (req) => {
      seen.push({
        method: req.method,
        path: new URL(req.url).pathname,
        cookie: req.headers.get("cookie"),
        body: await req.text(),
      });
      return Response.json(
        { from: "mcp" },
        { status: 401, headers: { "www-authenticate": "Bearer" } },
      );
    },
  });
  server = await testServer({ mcpUpstream: `http://127.0.0.1:${upstream.port}` });
  const closed = Bun.serve({ port: 0, fetch: () => new Response() });
  const gone = closed.port;
  await closed.stop(true);
  lonely = await testServer({ mcpUpstream: `http://127.0.0.1:${gone}` });
});
afterAll(async () => {
  await server.stop();
  await lonely.stop();
  await upstream.stop(true);
});

describe("the MCP server on the API's origin", () => {
  test("its paths are answered by it, status and headers kept, with no cookie sent along", async () => {
    for (const path of [
      "/mcp",
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp",
    ]) {
      const res = await fetch(new URL(path, server.url), {
        method: "POST",
        headers: { cookie: "pad_session=secret" },
        body: '{"hello":1}',
      });
      expect([path, res.status, res.headers.get("www-authenticate")]).toEqual([
        path,
        401,
        "Bearer",
      ]);
      expect(await res.json()).toEqual({ from: "mcp" });
    }
    expect(seen.map((s) => s.path)).toEqual([
      "/mcp",
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp",
    ]);
    expect(seen.every((s) => s.cookie === null && s.body === '{"hello":1}')).toBe(true);
  });

  test("nothing else is handed over", async () => {
    const before = seen.length;
    expect((await fetch(new URL("/api/notes", server.url))).status).not.toBe(401);
    expect(seen.length).toBe(before);
  });

  test("an MCP server that can't be reached is a 503", async () => {
    const res = await fetch(new URL("/mcp", lonely.url), { method: "POST" });
    expect([res.status, ((await res.json()) as { error: string }).error]).toEqual([
      503,
      "unavailable",
    ]);
  });
});
