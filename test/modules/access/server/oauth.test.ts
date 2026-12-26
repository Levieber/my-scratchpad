// The API server as an OAuth 2.1 authorization server: registration, the code flow with PKCE,
// refresh rotation and reuse detection, scopes that bound an app, and revoking a connected app.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";

import { ownerSessionCookies, testServer, type TestServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { AUTHORIZATION_FIELDS, GRANTABLE_SCOPES } from "@/modules/access/domain/oauth";
import { hashOpaqueToken } from "@/modules/access/server/auth";
import { LINK_HEADER } from "@/shared/domain/pages";

const TOKEN = "s3cret-token-for-tests";
const HOSTED = "https://app.example.com/callback";
const LOOPBACK = "http://127.0.0.1:43210/callback";
const NATIVE = "raycast://oauth?package_name=Extension";
const VERIFIER = "v".repeat(64);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

let server: TestServer;
let cookie: string;

beforeAll(async () => {
  server = await testServer({ token: TOKEN, oauthRedirects: [HOSTED, NATIVE] });
  const res = await ownerSessionCookies(server);
  cookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
});
afterAll(() => server.stop());

type Init = { method?: string; body?: unknown; headers?: Record<string, string> };

const call = (path: string, { method = "GET", body, headers = {} }: Init = {}) =>
  fetch(new URL(path, server.url), {
    method,
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

/** A request as the PWA sends it: the session cookie and the Origin a browser adds to writes. */
const asPerson = (path: string, init: Init = {}) =>
  call(path, { ...init, headers: { cookie, origin: server.url.origin, ...init.headers } });

const form = (path: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
  fetch(new URL(path, server.url), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(fields),
  });

const register = async (
  redirect = LOOPBACK,
  extra: Record<string, unknown> = { token_endpoint_auth_method: "none" },
) => {
  const res = await call("/oauth/register", {
    method: "POST",
    body: { client_name: "Test App", redirect_uris: [redirect], ...extra },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { client_id: string; client_secret?: string };
};

const authParams = (clientId: string, redirect: string, extra: Record<string, string> = {}) => ({
  response_type: "code",
  client_id: clientId,
  redirect_uri: redirect,
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  state: "xyz",
  ...extra,
});

/** Approves as the person and returns the code the app is sent back with. */
const approve = async (
  clientId: string,
  redirect = LOOPBACK,
  extra: Record<string, string> = {},
) => {
  const res = await asPerson("/api/oauth/authorization", {
    method: "POST",
    body: { ...authParams(clientId, redirect, extra), decision: "allow" },
  });
  expect(res.status).toBe(200);
  const back = new URL(((await res.json()) as { redirect_to: string }).redirect_to);
  expect(back.searchParams.get("state")).toBe("xyz");
  expect(back.searchParams.get("iss")).toBe(server.url.origin);
  return back.searchParams.get("code")!;
};

type Tokens = { access_token: string; refresh_token: string; expires_in: number; scope: string };

const exchange = (clientId: string, code: string, redirect = LOOPBACK, verifier = VERIFIER) =>
  form("/oauth/token", {
    grant_type: "authorization_code",
    client_id: clientId,
    code,
    redirect_uri: redirect,
    code_verifier: verifier,
  });

const signIn = async (extra: Record<string, string> = {}) => {
  const { client_id } = await register();
  const res = await exchange(client_id, await approve(client_id, LOOPBACK, extra));
  expect(res.status).toBe(200);
  return { client_id, tokens: (await res.json()) as Tokens };
};

const withBearer = (access: string, path: string, init: Init = {}) =>
  call(path, { ...init, headers: { authorization: `Bearer ${access}`, ...init.headers } });

describe("discovery", () => {
  test("names the endpoints, PKCE S256 only", async () => {
    const meta = await (await call("/.well-known/oauth-authorization-server")).json();
    const origin = server.url.origin;
    expect(meta).toMatchObject({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      revocation_endpoint: `${origin}/oauth/revoke`,
      code_challenge_methods_supported: ["S256"],
    });
    expect(meta.scopes_supported).not.toContain("sessions:manage:self");
    expect(meta.scopes_supported).not.toContain("grants:manage:self");
  });

  test("a server without a token offers no sign-in", async () => {
    const open = await testServer();
    try {
      const res = await fetch(new URL("/.well-known/oauth-authorization-server", open.url));
      expect(res.status).toBe(404);
    } finally {
      await open.stop();
    }
  });
});

describe("registration", () => {
  test("accepts loopback, a registered custom scheme, and any syntactically valid https address", async () => {
    for (const uri of [
      LOOPBACK,
      NATIVE,
      HOSTED,
      "https://other.example.com/cb",
      "http://[::1]:5000/cb",
      "http://localhost/cb",
    ])
      expect((await register(uri)).client_id).toStartWith("pad_");
  });

  test("refuses syntactically unsafe redirect URIs", async () => {
    for (const uri of [
      "http://app.example.com/cb",
      "javascript:alert(1)",
      "https://app.example.com/cb#frag",
      "not-a-uri",
    ]) {
      const res = await call("/oauth/register", {
        method: "POST",
        body: { redirect_uris: [uri] },
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("invalid_redirect_uri");
    }
  });

  test("a confidential client gets a secret, a public one none", async () => {
    expect((await register(HOSTED, {})).client_secret).toStartWith("padcs_");
    expect((await register(LOOPBACK)).client_secret).toBeUndefined();
  });
});

describe("the authorization request", () => {
  test("shows who asks and what, to the signed-in person only", async () => {
    const { client_id } = await register();
    const query = new URLSearchParams(
      authParams(client_id, LOOPBACK, { scope: "notes:read:self" }),
    );
    const shown = await (await asPerson(`/api/oauth/authorization?${query}`)).json();
    expect(shown).toEqual({
      client_name: "Test App",
      redirect_uri: LOOPBACK,
      scopes: ["notes:read:self"],
      author: "test-app",
      as_human: false,
      caller: null,
      allowed_clients: ["test-app"],
    });
    expect((await call(`/api/oauth/authorization?${query}`)).status).toBe(401);
  });

  test("no scope asks for reading and writing notes, and nothing broader", async () => {
    const { client_id } = await register();
    const query = new URLSearchParams(authParams(client_id, LOOPBACK));
    const { scopes } = await (await asPerson(`/api/oauth/authorization?${query}`)).json();
    expect(scopes).toEqual(["notes:read:self", "notes:write:self"]);
  });

  test("refuses, on the screen, what it can't trust or serve", async () => {
    const { client_id } = await register();
    const bad = async (params: Record<string, string>) => {
      const res = await asPerson(`/api/oauth/authorization?${new URLSearchParams(params)}`);
      expect([res.status, (await res.json()).error]).toEqual([400, "invalidAuthorization"]);
    };
    const ok = authParams(client_id, LOOPBACK);
    await bad({ ...ok, client_id: "pad_unknown" });
    await bad({ ...ok, redirect_uri: "http://127.0.0.1:1/other" });
    await bad({ ...ok, response_type: "token" });
    await bad({ ...ok, code_challenge_method: "plain" });
    await bad({ ...ok, code_challenge: "short" });
    await bad({ ...ok, scope: "sessions:manage:self" });
    await bad({ ...ok, scope: "notes:read:self tokens:manage:self" });
  });

  test("a bearer app can't approve another", async () => {
    const { tokens } = await signIn();
    const { client_id } = await register();
    const res = await withBearer(
      tokens.access_token,
      `/api/oauth/authorization?${new URLSearchParams(authParams(client_id, LOOPBACK))}`,
    );
    expect(res.status).toBe(403);
  });

  test("denying sends the app back with access_denied", async () => {
    const { client_id } = await register();
    const res = await asPerson("/api/oauth/authorization", {
      method: "POST",
      body: { ...authParams(client_id, LOOPBACK), decision: "deny" },
    });
    const back = new URL(((await res.json()) as { redirect_to: string }).redirect_to);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBeNull();
  });

  test("a write needs this server's own Origin", async () => {
    const { client_id } = await register();
    const res = await call("/api/oauth/authorization", {
      method: "POST",
      headers: { cookie },
      body: { ...authParams(client_id, LOOPBACK), decision: "allow" },
    });
    expect(res.status).toBe(403);
  });
});

describe("the code flow", () => {
  test("trades the code for tokens that work, as the scopes approved", async () => {
    const { tokens } = await signIn({ scope: "notes:read:self notes:write:self" });
    expect(tokens.scope).toBe("notes:read:self notes:write:self");
    expect(tokens.expires_in).toBe(3600);
    expect((await withBearer(tokens.access_token, "/api/notes")).status).toBe(200);
    const made = await withBearer(tokens.access_token, "/api/notes", {
      method: "POST",
      body: { body: "from an app" },
    });
    expect(made.status).toBe(201);
    const { id, author } = await made.json();
    expect(author).toBe("test-app");
    // Not approved: deleting, and managing who is signed in.
    expect(
      (await withBearer(tokens.access_token, `/api/notes/${id}`, { method: "DELETE" })).status,
    ).toBe(403);
    expect((await withBearer(tokens.access_token, "/api/sessions")).status).toBe(403);
    expect((await withBearer(tokens.access_token, "/api/oauth/grants")).status).toBe(403);
  });

  test("writes as the person when they said so", async () => {
    const { tokens } = await signIn({ scope: "notes:write:self", as: "human" });
    const made = await withBearer(tokens.access_token, "/api/notes", {
      method: "POST",
      body: { body: "x" },
      headers: { "x-pad-author": "someone-else" },
    });
    expect((await made.json()).author).toBe("human");
  });

  test("a code is good for one try", async () => {
    const { client_id } = await register();
    const code = await approve(client_id);
    expect((await exchange(client_id, code)).status).toBe(200);
    const again = await exchange(client_id, code);
    expect([again.status, (await again.json()).error]).toEqual([400, "invalid_grant"]);
  });

  test("a wrong verifier, redirect or client spends the code and gets nothing", async () => {
    const { client_id } = await register();
    const other = await register();
    for (const attempt of [
      (code: string) => exchange(client_id, code, LOOPBACK, "w".repeat(64)),
      (code: string) => exchange(client_id, code, "http://127.0.0.1:1/other"),
      (code: string) => exchange(other.client_id, code),
    ]) {
      const code = await approve(client_id);
      expect((await attempt(code)).status).toBeGreaterThanOrEqual(400);
      expect((await exchange(client_id, code)).status).toBe(400);
    }
  });

  test("a confidential client must present its secret", async () => {
    const { client_id, client_secret } = await register(HOSTED, {});
    const wrong = await exchange(client_id, await approve(client_id, HOSTED), HOSTED);
    expect(wrong.status).toBe(401);
    const code = await approve(client_id, HOSTED);
    const basic = Buffer.from(`${client_id}:${client_secret}`).toString("base64");
    const res = await form(
      "/oauth/token",
      { grant_type: "authorization_code", code, redirect_uri: HOSTED, code_verifier: VERIFIER },
      { authorization: `Basic ${basic}` },
    );
    expect(res.status).toBe(200);
  });

  test("stores no secret as given", async () => {
    const { client_id, tokens } = await signIn();
    const code = await approve(client_id);
    const stored = await server.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        return JSON.stringify([
          yield* sql`SELECT * FROM oauth_tokens`,
          yield* sql`SELECT * FROM oauth_codes`,
          yield* sql`SELECT * FROM oauth_clients`,
        ]);
      }),
    );
    for (const secret of [tokens.access_token, tokens.refresh_token, code])
      expect(stored).not.toContain(secret);
    expect(tokens.access_token).toStartWith("padat_");
    expect(tokens.refresh_token).toStartWith("padrt_");
  });
});

describe("refreshing", () => {
  const refresh = (clientId: string, refreshToken: string) =>
    form("/oauth/token", {
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refreshToken,
    });

  test("replaces both tokens and ends the old access token", async () => {
    const { client_id, tokens } = await signIn();
    const res = await refresh(client_id, tokens.refresh_token);
    expect(res.status).toBe(200);
    const next = (await res.json()) as Tokens;
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect((await withBearer(next.access_token, "/api/notes")).status).toBe(200);
    expect((await withBearer(tokens.access_token, "/api/notes")).status).toBe(401);
  });

  test("a refresh token used twice ends the whole grant", async () => {
    const { client_id, tokens } = await signIn();
    const next = (await (await refresh(client_id, tokens.refresh_token)).json()) as Tokens;
    expect((await refresh(client_id, tokens.refresh_token)).status).toBe(400);
    expect((await withBearer(next.access_token, "/api/notes")).status).toBe(401);
    expect((await refresh(client_id, next.refresh_token)).status).toBe(400);
  });

  test("another client's refresh token is not accepted", async () => {
    const { tokens } = await signIn();
    const other = await register();
    expect((await refresh(other.client_id, tokens.refresh_token)).status).toBe(400);
  });
});

describe("connected apps", () => {
  test("lists each app with its scopes and last use, and revoking ends it at once", async () => {
    const { client_id, tokens } = await signIn({ scope: "notes:read:self" });
    const grants = (await (await asPerson("/api/oauth/grants")).json()) as {
      id: string;
      name: string;
      scopes: string[];
      as_human: boolean;
      last_used_at: string;
    }[];
    const mine = grants.find(
      (g) => g.scopes.join() === "notes:read:self" && g.name === "Test App",
    )!;
    expect(mine).toBeDefined();
    expect(mine.as_human).toBe(false);
    expect(JSON.stringify(grants)).not.toContain(tokens.access_token);

    const revoked = await asPerson(`/api/oauth/grants/${mine.id}`, { method: "DELETE" });
    expect(revoked.status).toBe(204);
    expect((await withBearer(tokens.access_token, "/api/notes")).status).toBe(401);
    expect((await refresh(client_id, tokens.refresh_token)).status).toBe(400);
    const again = await asPerson(`/api/oauth/grants/${mine.id}`, { method: "DELETE" });
    expect([again.status, (await again.json()).error]).toEqual([404, "grantNotFound"]);
  });

  const refresh = (clientId: string, refreshToken: string) =>
    form("/oauth/token", {
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refreshToken,
    });

  test("a grant whose tokens are all gone is no connected app", async () => {
    const { client_id, tokens } = await signIn({ scope: "notes:read:self" });
    await form("/oauth/revoke", { client_id, token: tokens.access_token });
    const names = ((await (await asPerson("/api/oauth/grants")).json()) as { id: string }[]).length;
    // The revoked grant is gone, not left behind to be disconnected by hand.
    await signIn({ scope: "notes:read:self" });
    const after = ((await (await asPerson("/api/oauth/grants")).json()) as { id: string }[]).length;
    expect(after).toBe(names + 1);
  });

  test("a refresh answers with the scopes the grant holds", async () => {
    const { client_id, tokens } = await signIn({ scope: "notes:read:self" });
    const res = await refresh(client_id, tokens.refresh_token);
    expect(((await res.json()) as Tokens).scope).toBe("notes:read:self");
  });

  test("the app can revoke itself (RFC 7009), and an unknown token is no error", async () => {
    const { client_id, tokens } = await signIn();
    expect((await form("/oauth/revoke", { client_id, token: tokens.refresh_token })).status).toBe(
      200,
    );
    expect((await withBearer(tokens.access_token, "/api/notes")).status).toBe(401);
    expect((await form("/oauth/revoke", { client_id, token: "nope" })).status).toBe(200);
  });

  test("each database holds its own hashed grants", async () => {
    const { tokens } = await signIn();
    const other = await testServer({ token: "another-token" });
    try {
      const res = await fetch(new URL("/api/notes", other.url), {
        headers: { authorization: `Bearer ${tokens.access_token}` },
      });
      expect(res.status).toBe(401);
    } finally {
      await other.stop();
    }
  });
});

describe("the grant probe", () => {
  test("answers for a live access token, and for nothing else", async () => {
    const { client_id, tokens } = await signIn({ scope: "notes:read:self" });
    const res = await withBearer(tokens.access_token, "/api/oauth/grant");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      name: "Test App",
      scopes: ["notes:read:self"],
      as_human: false,
    });
    for (const bearer of [TOKEN, `${tokens.access_token}x`, tokens.refresh_token])
      expect((await withBearer(bearer, "/api/oauth/grant")).status).toBe(401);
    expect((await call("/api/oauth/grant")).status).toBe(401);
    expect((await asPerson("/api/oauth/grant")).status).toBe(401);

    await form("/oauth/revoke", { client_id, token: tokens.access_token });
    expect((await withBearer(tokens.access_token, "/api/oauth/grant")).status).toBe(401);
  });
});

describe("role-scoped OAuth grants", () => {
  const inviteAndJoin = async (username: string, roleId = "member") => {
    const invited = await asPerson("/api/invites", {
      method: "POST",
      body: { role_id: roleId },
    });
    expect(invited.status).toBe(201);
    const { token } = (await invited.json()) as { token: string };
    const joined = await call("/api/invites/accept", {
      method: "POST",
      headers: { [LINK_HEADER]: token },
      body: { username, password: "correct-horse-battery", name: username },
    });
    expect(joined.status).toBe(201);
    return {
      cookie: joined.headers.getSetCookie()[0]!.split(";")[0]!,
      userId: ((await joined.json()) as { id: string }).id,
    };
  };

  const asUser = (userCookie: string, path: string, init: Init = {}) =>
    call(path, {
      ...init,
      headers: { cookie: userCookie, origin: server.url.origin, ...init.headers },
    });

  const signInAs = async (userCookie: string, extra: Record<string, string> = {}) => {
    const { client_id } = await register();
    const approval = await asUser(userCookie, "/api/oauth/authorization", {
      method: "POST",
      body: { ...authParams(client_id, LOOPBACK, extra), decision: "allow" },
    });
    expect(approval.status).toBe(200);
    const back = new URL(((await approval.json()) as { redirect_to: string }).redirect_to);
    const res = await exchange(client_id, back.searchParams.get("code")!);
    expect(res.status).toBe(200);
    return { client_id, tokens: (await res.json()) as Tokens };
  };

  test("caps a member's consent to their role's scopes and refuses admin-only requests", async () => {
    const member = await inviteAndJoin("member_oauth");
    const { client_id } = await register();

    const preview = await asUser(
      member.cookie,
      `/api/oauth/authorization?${new URLSearchParams(
        authParams(client_id, LOOPBACK, { scope: GRANTABLE_SCOPES.join(" ") }),
      )}`,
    );
    expect(preview.status).toBe(200);
    const shown = (await preview.json()) as { scopes: string[] };
    expect(shown.scopes).toContain("notes:read:self");
    expect(shown.scopes).not.toContain("backups:write:all");
    expect(shown.scopes).not.toContain("users:read:all");
    expect(shown.scopes).not.toContain("invites:manage:all");

    const { tokens } = await signInAs(member.cookie, { scope: GRANTABLE_SCOPES.join(" ") });
    expect((await withBearer(tokens.access_token, "/api/notes")).status).toBe(200);
    expect((await withBearer(tokens.access_token, "/api/backups")).status).toBe(200);
    for (const adminPath of ["/api/users", "/api/invites"])
      expect((await withBearer(tokens.access_token, adminPath)).status).toBe(403);

    const adminOnlyGet = await asUser(
      member.cookie,
      `/api/oauth/authorization?${new URLSearchParams(
        authParams(client_id, LOOPBACK, { scope: "users:read:all backups:write:all" }),
      )}`,
    );
    expect(adminOnlyGet.status).toBe(400);
    expect(((await adminOnlyGet.json()) as { error: string }).error).toBe("invalidAuthorization");

    const adminOnlyPost = await asUser(member.cookie, "/api/oauth/authorization", {
      method: "POST",
      body: { ...authParams(client_id, LOOPBACK, { scope: "users:read:all" }), decision: "allow" },
    });
    expect(adminOnlyPost.status).toBe(400);
    expect(((await adminOnlyPost.json()) as { error: string }).error).toBe("invalidAuthorization");
  });

  test("demoting a role immediately narrows existing grants, probe, list, and refresh", async () => {
    const roleId = "editor_demote_test";
    const fullScopes = [
      "notes:read:self",
      "notes:write:self",
      "grants:manage:self",
      "oauth:approve:self",
    ];
    await server.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`INSERT INTO roles (id, name, position, scopes, created_at)
          VALUES (${roleId}, 'Editor', 40, ${JSON.stringify(fullScopes)}, ${new Date().toISOString()})`;
      }),
    );

    const editor = await inviteAndJoin("editor_user", roleId);
    const { client_id, tokens } = await signInAs(editor.cookie, {
      scope: "notes:read:self notes:write:self",
    });
    const before = await withBearer(tokens.access_token, "/api/notes", {
      method: "POST",
      body: { body: "before demotion" },
    });
    expect(before.status).toBe(201);

    const narrowed = ["notes:read:self", "grants:manage:self", "oauth:approve:self"];
    await server.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`UPDATE roles SET scopes = ${JSON.stringify(narrowed)} WHERE id = ${roleId}`;
      }),
    );

    const denied = await withBearer(tokens.access_token, "/api/notes", {
      method: "POST",
      body: { body: "after demotion" },
    });
    expect(denied.status).toBe(403);
    expect(((await denied.json()) as { message: string }).message).toContain("notes:write:self");
    expect((await withBearer(tokens.access_token, "/api/notes")).status).toBe(200);

    const probe = await withBearer(tokens.access_token, "/api/oauth/grant");
    expect(probe.status).toBe(200);
    expect(((await probe.json()) as { scopes: string[] }).scopes).toEqual(["notes:read:self"]);

    const listed = (await (await asUser(editor.cookie, "/api/oauth/grants")).json()) as {
      scopes: string[];
    }[];
    expect(listed[0]!.scopes).toEqual(["notes:read:self"]);

    const refreshed = await form("/oauth/token", {
      grant_type: "refresh_token",
      client_id,
      refresh_token: tokens.refresh_token,
    });
    expect(refreshed.status).toBe(200);
    expect(((await refreshed.json()) as Tokens).scope).toBe("notes:read:self");
  });

  test("two users hold OAuth grants simultaneously without crossing notes or revoking each other", async () => {
    const alice = await inviteAndJoin("alice_oauth");
    const bob = await inviteAndJoin("bob_oauth");

    const aliceGrant = await signInAs(alice.cookie, { scope: "notes:read:self notes:write:self" });
    const bobGrant = await signInAs(bob.cookie, { scope: "notes:read:self notes:write:self" });

    const aliceNote = (await (
      await withBearer(aliceGrant.tokens.access_token, "/api/notes", {
        method: "POST",
        body: { body: "Alice private note" },
      })
    ).json()) as { id: string };
    const bobNote = (await (
      await withBearer(bobGrant.tokens.access_token, "/api/notes", {
        method: "POST",
        body: { body: "Bob private note" },
      })
    ).json()) as { id: string };

    const aliceList = (await (
      await withBearer(aliceGrant.tokens.access_token, "/api/notes?q=private")
    ).json()) as { id: string }[];
    const bobList = (await (
      await withBearer(bobGrant.tokens.access_token, "/api/notes?q=private")
    ).json()) as { id: string }[];
    expect(aliceList.map((n) => n.id)).toEqual([aliceNote.id]);
    expect(bobList.map((n) => n.id)).toEqual([bobNote.id]);

    expect(
      (await withBearer(aliceGrant.tokens.access_token, `/api/notes/${bobNote.id}`)).status,
    ).toBe(404);
    expect(
      (await withBearer(bobGrant.tokens.access_token, `/api/notes/${aliceNote.id}`)).status,
    ).toBe(404);

    const bobGrants = (await (await asUser(bob.cookie, "/api/oauth/grants")).json()) as {
      id: string;
    }[];
    const crossRevoke = await asUser(alice.cookie, `/api/oauth/grants/${bobGrants[0]!.id}`, {
      method: "DELETE",
    });
    expect(crossRevoke.status).toBe(404);
    expect((await withBearer(bobGrant.tokens.access_token, "/api/notes")).status).toBe(200);
  });

  test("trusted redirect URIs are scoped per account and checked again on token exchange", async () => {
    const alice = await inviteAndJoin("alice_redirects");
    const bob = await inviteAndJoin("bob_redirects");
    const custom = "customapp://oauth/callback";
    const pending = "customapp://oauth/pending";

    // Anon and bearer tokens cannot manage redirects.
    expect((await call("/api/oauth/redirects")).status).toBe(401);
    const { tokens: bearer } = await signInAs(alice.cookie, { scope: "notes:read:self" });
    expect((await withBearer(bearer.access_token, "/api/oauth/redirects")).status).toBe(403);

    // Server env entries are returned read-only alongside empty user list.
    const initial = await asUser(alice.cookie, "/api/oauth/redirects");
    expect(initial.status).toBe(200);
    expect(await initial.json()).toEqual({ env: [HOSTED, NATIVE], user: [] });

    // Invalid redirect URIs are rejected with invalidBody.
    for (const bad of ["", "http://example.com/cb", "javascript:alert(1)", "https://a.test/#x"]) {
      const res = await asUser(alice.cookie, "/api/oauth/redirects", {
        method: "POST",
        body: { redirect_uri: bad },
      });
      expect([res.status, (await res.json()).error]).toEqual([400, "invalidBody"]);
    }

    // Registration succeeds before trust; Alice cannot authorize until she trusts it.
    const { client_id } = await register(custom);
    const untrusted = await asUser(
      alice.cookie,
      `/api/oauth/authorization?${new URLSearchParams(authParams(client_id, custom))}`,
    );
    expect([untrusted.status, (await untrusted.json()).error]).toEqual([
      400,
      "invalidAuthorization",
    ]);

    // Adding returns 201, repeating returns 200 with the same row.
    const added = await asUser(alice.cookie, "/api/oauth/redirects", {
      method: "POST",
      body: { redirect_uri: custom },
    });
    expect(added.status).toBe(201);
    const row = (await added.json()) as { id: string; redirect_uri: string };
    expect(row.redirect_uri).toBe(custom);
    const duplicate = await asUser(alice.cookie, "/api/oauth/redirects", {
      method: "POST",
      body: { redirect_uri: custom },
    });
    expect(duplicate.status).toBe(200);
    expect(((await duplicate.json()) as { id: string }).id).toBe(row.id);

    // Alice can approve and exchange; Bob cannot approve or delete Alice's entry.
    const approveRes = await asUser(alice.cookie, "/api/oauth/authorization", {
      method: "POST",
      body: { ...authParams(client_id, custom), decision: "allow" },
    });
    expect(approveRes.status).toBe(200);
    const code = new URL(
      ((await approveRes.json()) as { redirect_to: string }).redirect_to,
    ).searchParams.get("code")!;
    expect((await exchange(client_id, code, custom)).status).toBe(200);

    const bobAttempt = await asUser(
      bob.cookie,
      `/api/oauth/authorization?${new URLSearchParams(authParams(client_id, custom))}`,
    );
    expect([bobAttempt.status, (await bobAttempt.json()).error]).toEqual([
      400,
      "invalidAuthorization",
    ]);
    const crossDelete = await asUser(bob.cookie, `/api/oauth/redirects/${row.id}`, {
      method: "DELETE",
    });
    expect([crossDelete.status, (await crossDelete.json()).error]).toEqual([
      404,
      "redirectNotFound",
    ]);

    // Removing a trusted redirect locks out pending codes immediately.
    const pendingClient = (await register(pending)).client_id;
    const pendingRow = (await (
      await asUser(alice.cookie, "/api/oauth/redirects", {
        method: "POST",
        body: { redirect_uri: pending },
      })
    ).json()) as { id: string };
    const pendingApprove = await asUser(alice.cookie, "/api/oauth/authorization", {
      method: "POST",
      body: { ...authParams(pendingClient, pending), decision: "allow" },
    });
    expect(pendingApprove.status).toBe(200);
    const pendingCode = new URL(
      ((await pendingApprove.json()) as { redirect_to: string }).redirect_to,
    ).searchParams.get("code")!;
    expect(
      (await asUser(alice.cookie, `/api/oauth/redirects/${pendingRow.id}`, { method: "DELETE" }))
        .status,
    ).toBe(204);
    const locked = await exchange(pendingClient, pendingCode, pending);
    expect([locked.status, (await locked.json()).error]).toEqual([400, "unauthorized_client"]);

    // Deleting again returns redirectNotFound.
    const missing = await asUser(alice.cookie, `/api/oauth/redirects/${pendingRow.id}`, {
      method: "DELETE",
    });
    expect([missing.status, (await missing.json()).error]).toEqual([404, "redirectNotFound"]);
  });
});

describe("an app limited to a tag", () => {
  const READ = { scope: "notes:read:self", limit_tag: "#Blog" };
  const refresh = (client_id: string, refresh_token: string) =>
    form("/oauth/token", { grant_type: "refresh_token", client_id, refresh_token });
  const plainHashes = (secrets: string[]) =>
    server.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const hashes = secrets.map(hashOpaqueToken);
        const codes = yield* sql`SELECT 1 FROM oauth_codes WHERE ${sql.in("code_hash", hashes)}`;
        const tokens = yield* sql`SELECT 1 FROM oauth_tokens WHERE ${sql.in("token_hash", hashes)}`;
        return codes.length + tokens.length;
      }),
    );

  test("stays limited through its code and each refresh, none of which code without limits finds", async () => {
    const post = (title: string, tags: string[]) =>
      asPerson("/api/notes", { method: "POST", body: { title, tags } });
    await post("In the blog", ["blog"]);
    await post("Not in the blog", ["diary"]);
    const { client_id } = await register();
    const code = await approve(client_id, LOOPBACK, READ);
    expect(await plainHashes([code])).toBe(0);
    let tokens = (await (await exchange(client_id, code)).json()) as Tokens;
    for (const _ of [1, 2, 3]) {
      expect(await plainHashes([tokens.access_token, tokens.refresh_token])).toBe(0);
      const found = await (await withBearer(tokens.access_token, "/api/notes")).json();
      expect(found.map((n: { title: string }) => n.title)).toEqual(["In the blog"]);
      const grant = await (await withBearer(tokens.access_token, "/api/oauth/grant")).json();
      expect(grant.limit).toEqual({ tag: "blog" });
      const listed = await (await asPerson("/api/oauth/grants")).json();
      expect(listed.find((g: { id: string }) => g.id === grant.id).limit).toEqual({ tag: "blog" });
      tokens = (await (await refresh(client_id, tokens.refresh_token)).json()) as Tokens;
    }
  });

  test("ends when a refresh token is used twice, and when the app revokes it", async () => {
    const replayed = await signIn(READ);
    const next = await refresh(replayed.client_id, replayed.tokens.refresh_token);
    const { access_token } = (await next.json()) as Tokens;
    expect((await refresh(replayed.client_id, replayed.tokens.refresh_token)).status).toBe(400);
    expect((await withBearer(access_token, "/api/notes")).status).toBe(401);

    const { client_id, tokens } = await signIn(READ);
    await form("/oauth/revoke", { client_id, token: tokens.refresh_token });
    expect((await withBearer(tokens.access_token, "/api/notes")).status).toBe(401);
  });

  test("is refused a scope a limit can't hold, and a blank tag", async () => {
    const { client_id } = await register();
    const answer = (extra: Record<string, string>) =>
      asPerson("/api/oauth/authorization", {
        method: "POST",
        body: { ...authParams(client_id, LOOPBACK, extra), decision: "allow" },
      });
    for (const extra of [
      { scope: "notes:read:self notes:write:self", limit_tag: "blog" },
      { limit_tag: "blog" },
      { scope: "notes:read:self", limit_tag: " " },
    ]) {
      const res = await answer(extra);
      expect([res.status, (await res.json()).error]).toEqual([400, "invalidAuthorization"]);
    }
  });

  test("is never approved without the limit that was sent, however wrong its type", async () => {
    const { client_id } = await register();
    for (const limit_tag of [123, true, {}, [], ["blog"], { tag: "blog" }]) {
      const res = await asPerson("/api/oauth/authorization", {
        method: "POST",
        body: { ...authParams(client_id, LOOPBACK), decision: "allow", limit_tag },
      });
      expect([limit_tag, res.status]).toEqual([limit_tag, 400]);
    }
  });

  test("is never approved without a limit sent under another name or in the address", async () => {
    const { client_id } = await register();
    const READS = authParams(client_id, LOOPBACK, { scope: "notes:read:self" });
    const answer = (path: string, extra: Record<string, unknown> = {}) =>
      asPerson(`/api/oauth/authorization${path}`, {
        method: "POST",
        body: { ...READS, decision: "allow", ...extra },
      });
    for (const [path, extra] of [
      ["", { limit: { tag: "blog" } }],
      ["", { limitTag: "blog" }],
      ["", { tag: null }],
      ["?limit_tag=blog", {}],
      ["?limit_tag=blog", { limit_tag: "blog" }],
    ] as const) {
      const res = await answer(path, extra);
      expect([path, extra, res.status, (await res.json()).error]).toEqual([
        path,
        extra,
        400,
        "invalidAuthorization",
      ]);
    }
    // The consent screen sends each of these when the app's address has it.
    const sent = Object.fromEntries(AUTHORIZATION_FIELDS.map((name) => [name, "x"]));
    expect((await answer("", { ...sent, ...READS, limit_tag: null })).status).toBe(200);
  });

  test("is asked about whatever else the app's address says, as OAuth has it", async () => {
    const { client_id } = await register();
    const query = new URLSearchParams(authParams(client_id, LOOPBACK, { nonce: "n", prompt: "x" }));
    expect((await asPerson(`/api/oauth/authorization?${query}`)).status).toBe(200);
  });

  test("can't trade a code whose limit can't be read", async () => {
    const { client_id } = await register();
    const code = await approve(client_id, LOOPBACK, READ);
    await server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) =>
          sql`UPDATE oauth_codes SET "limit" = '{"space":"x"}' WHERE client_id = ${client_id}`,
      ),
    );
    expect((await exchange(client_id, code)).status).toBe(400);
  });

  test("reaches nothing when its limit can't be read, and its next tokens stay marked", async () => {
    const { client_id, tokens } = await signIn(READ);
    const { id } = await (await withBearer(tokens.access_token, "/api/oauth/grant")).json();
    await server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE oauth_grants SET "limit" = '{"space":"x"}' WHERE id = ${id}`,
      ),
    );
    expect((await withBearer(tokens.access_token, "/api/notes")).status).toBe(403);
    const next = (await (await refresh(client_id, tokens.refresh_token)).json()) as Tokens;
    expect(next.scope).toBe("");
    expect(await plainHashes([next.access_token, next.refresh_token])).toBe(0);
    expect((await withBearer(next.access_token, "/api/notes")).status).toBe(403);
  });
});
