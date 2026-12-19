import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";

import {
  discoverAuthorizationServerMetadata,
  discoverOAuthProtectedResourceMetadata,
} from "@modelcontextprotocol/sdk/client/auth.js";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as ManagedRuntime from "effect/ManagedRuntime";

import { mcpHttpLayer, type McpHttpOptions } from "@/mcp/http";
import { MCP_SCOPES } from "@/mcp/resource";

// The MCP server as a hosted client reaches it: over HTTP, in front of a real API that is also the
// authorization server. A person approves on the API; the MCP server only recognizes the token.
const TOKEN = "owner-token-for-tests";
const CALLBACK = "http://127.0.0.1:43210/callback";
const VERIFIER = "v".repeat(64);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

const freePort = () => {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = probe.port as number;
  void probe.stop(true);
  return port;
};

type Log = { level: string; message: unknown; annotations: Record<string, unknown> };

let api: TestServer;
let apiOrigin: string;
let cookie: string;
let base: string;
let logs: Log[];
let stop: () => Promise<void>;

const startServer = async (
  options: Partial<Pick<McpHttpOptions, "oauthRedirects" | "authorizationServer">> = {},
  apiUrl = apiOrigin,
  sink: Logger.Logger<unknown, void> = Logger.map(Logger.formatStructured, () => undefined),
) => {
  // Another process can take the port between the probe and the bind: pick again.
  for (let attempt = 1; ; attempt++) {
    const port = freePort();
    const url = `http://127.0.0.1:${port}`;
    const runtime = ManagedRuntime.make(
      mcpHttpLayer({ api: { url: apiUrl }, publicUrl: url, ...options, port }).pipe(
        Layer.provide(Logger.layer([sink])),
      ),
    );
    try {
      await runtime.runPromise(Effect.void);
    } catch (error) {
      await runtime.dispose();
      if (attempt < 5 && /EADDRINUSE|in use/.test(String(error))) continue;
      throw error;
    }
    return { url, stop: () => runtime.dispose() };
  }
};

beforeAll(async () => {
  api = await testServer({ token: TOKEN });
  apiOrigin = api.url.origin;
  const res = await fetch(new URL("/api/session", api.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: TOKEN }),
  });
  cookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
  logs = [];
  const server = await startServer(
    {},
    apiOrigin,
    Logger.map(Logger.formatStructured, (entry) => void logs.push(entry)),
  );
  base = server.url;
  stop = server.stop;
});

afterAll(async () => {
  await stop();
  await api.stop();
});

/** What a connector does at the API: register, be approved by the person, swap the code. */
const connectorToken = async (name?: string, scope = MCP_SCOPES.join(" "), asHuman = false) => {
  const registered = await fetch(new URL("/oauth/register", api.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...(name !== undefined && { client_name: name }),
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: "none",
    }),
  });
  const { client_id } = (await registered.json()) as { client_id: string };
  const approval = await fetch(new URL("/api/oauth/authorization", api.url), {
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin: apiOrigin },
    body: JSON.stringify({
      response_type: "code",
      client_id,
      redirect_uri: CALLBACK,
      code_challenge: CHALLENGE,
      code_challenge_method: "S256",
      state: "s",
      scope,
      decision: "allow",
      as: asHuman ? "human" : "app",
    }),
  });
  const back = new URL(((await approval.json()) as { redirect_to: string }).redirect_to);
  const res = await fetch(new URL("/oauth/token", api.url), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id,
      code: back.searchParams.get("code")!,
      redirect_uri: CALLBACK,
      code_verifier: VERIFIER,
    }),
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { access_token: string }).access_token;
};

const mcpHeaders = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};
const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  },
};
const postMcp = (headers: Record<string, string> = {}, url = base) =>
  fetch(`${url}/mcp`, {
    method: "POST",
    headers: { ...mcpHeaders, ...headers },
    body: JSON.stringify(initialize),
  });

const connectWith = async (accessToken: string, url = base) => {
  const client = new McpClient({ name: "claude.ai", version: "0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${accessToken}` } },
    }),
  );
  return client;
};

const createNote = async (client: McpClient, body: string) => {
  const result = (await client.callTool({
    name: "scratchpad_create",
    arguments: { body },
  })) as { content: { text: string }[]; isError?: boolean };
  return JSON.parse(result.content[0]?.text ?? "{}") as { id: string; author: string };
};

describe("discovery", () => {
  test("/mcp without a token answers 401 with the challenge that leads to the metadata", async () => {
    const res = await postMcp();
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp", scope="${MCP_SCOPES.join(" ")}"`,
    );
    expect(await res.json()).toMatchObject({ error: "unauthorized" });
    for (const method of ["GET", "DELETE"])
      expect((await fetch(`${base}/mcp`, { method })).status).toBe(401);
  });

  test("the SDK finds the resource, and the API as its authorization server", async () => {
    const resource = await discoverOAuthProtectedResourceMetadata(`${base}/mcp`);
    expect(resource).toMatchObject({
      resource: `${base}/mcp`,
      authorization_servers: [apiOrigin],
      scopes_supported: [...MCP_SCOPES],
    });
    const server = await discoverAuthorizationServerMetadata(apiOrigin);
    expect(server).toMatchObject({
      issuer: apiOrigin,
      registration_endpoint: `${apiOrigin}/oauth/register`,
      code_challenge_methods_supported: ["S256"],
    });
  });

  test("the MCP server has no authorization endpoints of its own", async () => {
    for (const path of [
      "/register",
      "/authorize",
      "/token",
      "/.well-known/oauth-authorization-server",
    ])
      expect((await fetch(`${base}${path}`)).status).toBe(404);
  });

  test("health and the root page need no token; anything else is a 404", async () => {
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true });
    expect(await (await fetch(base)).text()).toContain(`${base}/mcp`);
    const res = await fetch(`${base}/nowhere`);
    expect([res.status, ((await res.json()) as { error: string }).error]).toEqual([
      404,
      "notFound",
    ]);
  });
});

describe("a connector signed in at the API", () => {
  let access: string;
  let mcp: McpClient;

  beforeAll(async () => {
    access = await connectorToken("Claude");
    mcp = await connectWith(access);
  });
  afterAll(() => mcp.close());

  test("lists the note tools", async () => {
    const names = (await mcp.listTools()).tools.map((t) => t.name);
    expect(names).toContain("scratchpad_search");
    expect(names).toContain("scratchpad_save_view");
  });

  test("a write is the connector's own, under the name it registered with", async () => {
    const created = await createNote(mcp, "# From a connector\nhello");
    expect(created.author).toBe("claude");
    const res = await fetch(new URL(`/api/notes/${created.id}`, api.url), {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(((await res.json()) as { title: string }).title).toBe("From a connector");
  });

  test("every tool the server offers is within the scopes it asks for", async () => {
    for (const name of ["scratchpad_activity", "scratchpad_trash", "scratchpad_views"]) {
      const result = (await mcp.callTool({ name, arguments: {} })) as { isError?: boolean };
      expect([name, result.isError ?? false]).toEqual([name, false]);
    }
  });

  test("nothing logged carries a token", () => {
    const logged = JSON.stringify(logs);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain(access);
  });
});

describe("the MCP endpoint", () => {
  test("refuses what is no live access token, naming invalid_token", async () => {
    const access = await connectorToken("Revoked");
    const registered = (await (
      await fetch(new URL("/api/oauth/grants", api.url), { headers: { cookie } })
    ).json()) as { id: string; name: string }[];
    expect((await postMcp({ authorization: `Bearer ${access}` })).status).toBe(200);
    for (const token of [TOKEN, `${access}x`, "padat_nothing"]) {
      const res = await postMcp({ authorization: `Bearer ${token}` });
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
    }
    const grant = registered.find((g) => g.name === "Revoked")!;
    await fetch(new URL(`/api/oauth/grants/${grant.id}`, api.url), {
      method: "DELETE",
      headers: { cookie, origin: apiOrigin },
    });
    expect((await postMcp({ authorization: `Bearer ${access}` })).status).toBe(401);
  });

  test("the scopes the person approved bound the tools", async () => {
    const reader = await connectWith(await connectorToken("Reader", "notes:read:self"));
    try {
      const result = (await reader.callTool({
        name: "scratchpad_create",
        arguments: { body: "# Not allowed" },
      })) as { isError?: boolean };
      expect(result.isError).toBe(true);
    } finally {
      await reader.close();
    }
  });

  test("a browser page from another site is refused even with a token", async () => {
    const access = await connectorToken("Browser");
    const res = await postMcp({
      authorization: `Bearer ${access}`,
      origin: "https://evil.example",
    });
    expect(res.status).toBe(403);
  });

  test("an API that can't be reached is a 503, not a reason to sign in again", async () => {
    const access = await connectorToken("Offline");
    const server = await startServer({}, `http://127.0.0.1:${freePort()}`);
    try {
      const res = await postMcp({ authorization: `Bearer ${access}` }, server.url);
      expect(res.status).toBe(503);
    } finally {
      await server.stop();
    }
  });

  test("the Origin check follows the https entries of the allowed redirects", async () => {
    const server = await startServer({
      oauthRedirects: [
        "https://chatgpt.com/connector_platform_oauth_redirect",
        "cursor://anysphere.cursor-retrieval/oauth/user-callback",
      ],
    });
    try {
      const access = await connectorToken("Origins");
      const post = (origin: string) =>
        postMcp({ authorization: `Bearer ${access}`, origin }, server.url);
      expect((await post("https://chatgpt.com")).status).toBe(200);
      expect((await post("https://claude.ai")).status).toBe(403);
    } finally {
      await server.stop();
    }
  });
});

describe("authors", () => {
  const authorOfWrite = async (name?: string, asHuman = false) => {
    const client = await connectWith(await connectorToken(name, undefined, asHuman));
    try {
      return (await createNote(client, "# Who wrote this")).author;
    } finally {
      await client.close();
    }
  };

  test("two clients of the same server each write under their own name", async () => {
    expect(await authorOfWrite("Codex")).toBe("codex");
    expect(await authorOfWrite("Cursor Agent")).toBe("cursor-agent");
  });

  test("a client registered without a name writes under the API's placeholder for it", async () => {
    expect(await authorOfWrite()).toBe("unnamed-app");
  });

  test("a person who chose to be the author is the author", async () => {
    expect(await authorOfWrite("Codex", true)).toBe("human");
  });
});
