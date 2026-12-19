// An agent's grant against a real server: approved through the browser flow, then used.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ensureGrant, realWays, scopesFor } from "@integrations/agents/grant";
import { testServer, type TestServer } from "@test/support";
import * as Effect from "effect/Effect";

import { type ApiError, Client } from "@/client/client";
import { ClientConfig } from "@/config/client";

const TOKEN = "s3cret-token-for-tests";
let server: TestServer;
let cookie: string;
const dir = mkdtempSync(join(tmpdir(), "pad-grant-live-"));

beforeAll(async () => {
  server = await testServer({ token: TOKEN });
  const res = await fetch(new URL("/api/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: TOKEN }),
  });
  cookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
});
afterAll(() => {
  void server.stop();
  rmSync(dir, { recursive: true, force: true });
});

/** The person approving in the browser, as they are signed in. */
const approve = async (address: string) => {
  const query = Object.fromEntries(new URL(address).searchParams);
  const asked = await fetch(new URL("/api/oauth/authorization", server.url), {
    method: "POST",
    headers: { cookie, origin: server.url.origin, "content-type": "application/json" },
    body: JSON.stringify({ ...query, decision: "allow" }),
  });
  const { redirect_to } = (await asked.json()) as { redirect_to: string };
  await fetch(redirect_to);
};

describe("an agent's grant on a real server", () => {
  test("one sign-in serves its MCP server and its pad, each write saying which", async () => {
    const path = join(dir, "claude-code.json");
    const ways = realWays((address) => void approve(address));
    const writes = { author: "claude", caller: "claude-code" };
    const options = { name: "claude-code", path, url: server.url.origin, scopes: scopesFor([]) };
    await ensureGrant({ ...options, writes }, ways);

    const made = (client: "mcp" | "pad") =>
      Effect.runPromise(
        Effect.provide(
          Effect.flatMap(Client, (c) => c.create({ body: `from ${client}` })),
          Client.layer(client, { author: "someone" }, ClientConfig.layerAt({ file: path })),
        ),
      );
    expect(await made("mcp")).toMatchObject({ ...writes, client: "mcp" });
    expect(await made("pad")).toMatchObject({ ...writes, client: "pad" });
  });

  test("reads and writes as the agent, and is refused a delete naming the scope", async () => {
    const path = join(dir, "codex.json");
    const ways = realWays((address) => void approve(address));
    const writes = { author: "codex", caller: "codex-cli" };
    const options = { name: "codex", path, url: server.url.origin, scopes: scopesFor([]) };
    await ensureGrant({ ...options, writes }, ways);

    const layer = Client.layer("mcp", { author: "agent" }, ClientConfig.layerAt({ file: path }));
    const use = <A>(call: (client: Client["Service"]) => Effect.Effect<A, ApiError>) =>
      Effect.runPromise(Effect.provide(Effect.flatMap(Client, call), layer));

    await use((c) => c.list({ limit: 1 }));
    const made = await use((c) => c.create({ body: "from the agent" }));
    // The grant's author, whatever name the MCP handshake carried.
    expect(made.author).toBe("codex");

    const refused = await use((c) =>
      Effect.match(c.delete(made.id), {
        onSuccess: () => undefined,
        onFailure: (e) => e,
      }),
    );
    expect(refused?.status).toBe(403);
    expect(refused?.message).toContain("notes:delete:self");
  });
});
