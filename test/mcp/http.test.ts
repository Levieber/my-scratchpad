import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";

import {
  discoverAuthorizationServerMetadata,
  discoverOAuthProtectedResourceMetadata,
} from "@modelcontextprotocol/sdk/client/auth.js";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ownerSessionCookies, type TestServer, testServer, unreachable } from "@test/support";

import { MCP_SCOPES } from "@/mcp/resource";
import { LINK_HEADER } from "@/shared/domain/pages";

// The remote MCP server as a hosted client reaches it: mounted on a real API, which is also the
// authorization server and the resource's origin. A person approves on the API; the MCP routes
// only recognize the token.
const TOKEN = "owner-token-for-tests";
const CALLBACK = "http://127.0.0.1:43210/callback";
const VERIFIER = "v".repeat(64);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

let api: TestServer;
let base: string;

beforeAll(async () => {
  api = await testServer({ token: TOKEN, mcp: {} });
  base = api.url.origin;
});

afterAll(() => api.stop());

/** The person's session at a server, as the PWA holds it. */
const signIn = async (server = api) => {
  const session = await ownerSessionCookies(server);
  return session.headers.getSetCookie()[0]!.split(";")[0]!;
};

/** What a connector does at the API: register, be approved by the person, swap the code. */
const connectorToken = async (
  name?: string,
  scope = MCP_SCOPES.join(" "),
  asHuman = false,
  server = api,
  sessionCookie?: string,
) => {
  const origin = server.url.origin;
  const cookie = sessionCookie ?? (await signIn(server));
  const registered = await fetch(new URL("/oauth/register", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...(name !== undefined && { client_name: name }),
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: "none",
    }),
  });
  const { client_id } = (await registered.json()) as { client_id: string };
  const approval = await fetch(new URL("/api/oauth/authorization", server.url), {
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin },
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
  const res = await fetch(new URL("/oauth/token", server.url), {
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

/** A note made through `client`, as it is read back. */
const createNote = async (client: McpClient, body: string) => {
  const answerOf = async (name: string, args: Record<string, unknown>) => {
    const result = (await client.callTool({ name, arguments: args })) as {
      content: { text: string }[];
    };
    return JSON.parse(result.content[0]?.text ?? "{}") as { id: string; author: string };
  };
  const { id } = await answerOf("scratchpad_create", { body });
  return answerOf("scratchpad_get", { id });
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
      authorization_servers: [base],
      scopes_supported: [...MCP_SCOPES],
    });
    const server = await discoverAuthorizationServerMetadata(base);
    expect(server).toMatchObject({
      issuer: base,
      registration_endpoint: `${base}/oauth/register`,
      code_challenge_methods_supported: ["S256"],
    });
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
    const logged = JSON.stringify(api.logs);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain(access);
  });
});

describe("the MCP endpoint", () => {
  test("refuses what is no live access token, naming invalid_token", async () => {
    const access = await connectorToken("Revoked");
    const cookie = await signIn();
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
      headers: { cookie, origin: base },
    });
    expect((await postMcp({ authorization: `Bearer ${access}` })).status).toBe(401);
  });

  test("the scopes the person approved bound every tool, reads and writes alike", async () => {
    const owner = await connectWith(await connectorToken("Owner"));
    const reader = await connectWith(await connectorToken("Reader", "notes:read:self"));
    try {
      const { id } = await createNote(owner, "# Held by the owner");
      const call = async (name: string, args: Record<string, unknown>) =>
        ((await reader.callTool({ name, arguments: args })) as { isError?: boolean }).isError ??
        false;
      // What the token's scope covers works...
      expect(await call("scratchpad_search", { query: "owner" })).toBe(false);
      expect(await call("scratchpad_get", { id })).toBe(false);
      // ...and nothing else does, through any tool: each is refused by the API, not by the tool.
      for (const [name, args] of [
        ["scratchpad_create", { body: "# Not allowed" }],
        ["scratchpad_update", { id, body: "# Changed" }],
        ["scratchpad_delete", { id }],
        ["scratchpad_pin", { id }],
        ["scratchpad_share", { id }],
        ["scratchpad_trash", {}],
        ["scratchpad_views", {}],
        ["scratchpad_activity", {}],
      ] as const)
        expect([name, await call(name, args)]).toEqual([name, true]);
      const kept = await owner.callTool({ name: "scratchpad_get", arguments: { id } });
      expect(JSON.stringify(kept)).toContain("Held by the owner");
    } finally {
      await owner.close();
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
    using nowhere = unreachable();
    const server = await testServer({ token: TOKEN, mcp: { apiUrl: nowhere.url } });
    try {
      const res = await postMcp({ authorization: `Bearer ${access}` }, server.url.origin);
      expect(res.status).toBe(503);
    } finally {
      await server.stop();
    }
  });

  test("the Origin check follows the https entries of the allowed redirects", async () => {
    const server = await testServer({
      token: TOKEN,
      mcp: {
        oauthRedirects: [
          "https://chatgpt.com/connector_platform_oauth_redirect",
          "cursor://anysphere.cursor-retrieval/oauth/user-callback",
        ],
      },
    });
    try {
      const access = await connectorToken("Origins", undefined, false, server);
      const post = (origin: string) =>
        postMcp({ authorization: `Bearer ${access}`, origin }, server.url.origin);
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

describe("multi-user isolation", () => {
  const joinMember = async (username: string) => {
    const ownerCookie = await signIn();
    const invited = await fetch(new URL("/api/invites", api.url), {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerCookie, origin: base },
      body: JSON.stringify({ role_id: "member" }),
    });
    expect(invited.status).toBe(201);
    const { token } = (await invited.json()) as { token: string };
    const joined = await fetch(new URL("/api/invites/accept", api.url), {
      method: "POST",
      headers: { "content-type": "application/json", [LINK_HEADER]: token },
      body: JSON.stringify({ username, password: "correct-horse-battery", name: username }),
    });
    expect(joined.status).toBe(201);
    return joined.headers.getSetCookie()[0]!.split(";")[0]!;
  };

  test("two users connected over MCP simultaneously cannot see each other's notes", async () => {
    const aliceCookie = await joinMember("alice_mcp");
    const bobCookie = await joinMember("bob_mcp");
    const alice = await connectWith(
      await connectorToken("Alice MCP", undefined, false, api, aliceCookie),
    );
    const bob = await connectWith(
      await connectorToken("Bob MCP", undefined, false, api, bobCookie),
    );
    try {
      const aliceNote = await createNote(alice, "# Alice MCP note");
      const bobNote = await createNote(bob, "# Bob MCP note");
      const readBack = async (client: McpClient, id: string) =>
        client.callTool({ name: "scratchpad_get", arguments: { id } });

      expect((await readBack(alice, aliceNote.id)).isError).toBeFalsy();
      expect((await readBack(alice, bobNote.id)).isError).toBe(true);
      expect((await readBack(bob, bobNote.id)).isError).toBeFalsy();
      expect((await readBack(bob, aliceNote.id)).isError).toBe(true);
    } finally {
      await alice.close();
      await bob.close();
    }
  });
});

describe("the log of tool calls", () => {
  const linesOf = (message: string, since: number) =>
    api.logs.slice(since).flatMap((l) => (l.message === message ? [l.annotations] : []));

  test("one line per call says how it went, under the id its API requests share", async () => {
    const mcp = await connectWith(await connectorToken("Logged"));
    const since = api.logs.length;
    const call = (name: string, args: Record<string, unknown>) =>
      mcp.callTool({ name, arguments: args }) as Promise<{ content: { text: string }[] }>;
    await call("scratchpad_create", { body: "zebra body", tags: ["zebra"] });
    const missing = await call("scratchpad_get", { id: "zebra" });
    await call("scratchpad_diff", { zebra: "zebra" });
    await call("scratchpad_delete_view", { name: "zebra" });

    const calls = linesOf("tool", since);
    expect(calls.map(({ tool, ok, code }) => [tool, ok, code])).toEqual([
      ["scratchpad_create", true, undefined],
      ["scratchpad_get", false, "noteNotFound"],
      ["scratchpad_diff", false, "invalidArguments"],
      ["scratchpad_delete_view", false, "viewNotFound"],
    ]);
    const requests = linesOf("request", since);
    const under = (id: unknown) =>
      requests
        .filter((r) => r["requestId"] === id)
        .map((r) => [r["route"], r["client"], r["operation"]]);
    expect(under(calls[1]!["requestId"])).toEqual([
      ["/api/oauth/grant", "mcp", undefined],
      ["/api/notes/:id", "mcp", "scratchpad_get"],
      ["/mcp", "unknown", undefined],
    ]);
    expect(missing.content[0]!.text).toEndWith(`(request ${String(calls[1]!["requestId"])})`);
    expect(JSON.stringify(api.logs.slice(since))).not.toContain("zebra");
    await mcp.close();
  });
});
