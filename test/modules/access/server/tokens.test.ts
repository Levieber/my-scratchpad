// Personal access tokens: creation (secret shown once), scope & expiry capping, bound attribution,
// role-demotion narrowing, revocation, user-removal cleanup, and SHA-256 hashing independent of env.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { ownerSessionCookies, testServer, type TestServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { hashOpaqueToken } from "@/modules/access/server/auth";
import { LINK_HEADER } from "@/shared/domain/pages";

const TOKEN = "bootstrap-test-token";
let server: TestServer;
let ownerCookie: string;

beforeAll(async () => {
  server = await testServer({ token: TOKEN });
  const res = await ownerSessionCookies(server);
  ownerCookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
});
afterAll(() => server.stop());

const call = (
  path: string,
  {
    method = "GET",
    body,
    headers = {},
  }: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) =>
  fetch(new URL(path, server.url), {
    method,
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

const asCookie = (
  cookie: string,
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) => call(path, { ...init, headers: { cookie, origin: server.url.origin, ...init.headers } });

const asToken = (
  secret: string,
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) => call(path, { ...init, headers: { authorization: `Bearer ${secret}`, ...init.headers } });

const inviteAndJoin = async (username: string, roleId = "member") => {
  const invited = await asCookie(ownerCookie, "/api/invites", {
    method: "POST",
    body: { role_id: roleId },
  });
  const { token } = (await invited.json()) as { token: string };
  const joined = await call("/api/invites/accept", {
    method: "POST",
    headers: { [LINK_HEADER]: token },
    body: { username, password: "correct-horse-battery", name: username },
  });
  return {
    cookie: joined.headers.getSetCookie()[0]!.split(";")[0]!,
    userId: ((await joined.json()) as { id: string }).id,
  };
};

describe("personal access tokens", () => {
  test("creates a token once, stores only its hash, enforces bound attribution, and revokes cleanly", async () => {
    const createdRes = await asCookie(ownerCookie, "/api/tokens", {
      method: "POST",
      body: {
        name: "Backup Bot",
        scopes: ["notes:read:self", "notes:write:self"],
        author: "token",
        client: "shortcut",
        caller: "ios",
        expires_in: "1d",
      },
    });
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as {
      id: string;
      token: string;
      scopes: string[];
      author: string;
      client: string;
      caller: string;
      expires_at: string;
    };
    expect(createdRes.headers.get("location")).toBe(`/api/tokens/${created.id}`);
    expect(created.token).toStartWith("padpat_");
    expect(created.author).toBe("backup-bot");
    expect(created.client).toBe("shortcut");
    expect(created.caller).toBe("ios");

    // Stored hashed, never in clear text.
    const stored = await server.run(
      Effect.flatMap(SqlClient.SqlClient, (sql) => sql`SELECT token_hash FROM personal_tokens`),
    );
    expect(JSON.stringify(stored)).not.toContain(created.token);

    // Listing never returns the secret.
    const listed = (await (await asCookie(ownerCookie, "/api/tokens")).json()) as {
      id: string;
      name: string;
    }[];
    expect(JSON.stringify(listed)).not.toContain(created.token);
    expect(listed.some((t) => t.id === created.id)).toBe(true);

    // Bound attribution cannot be overridden by request headers.
    const noteRes = await asToken(created.token, "/api/notes", {
      method: "POST",
      body: { body: "Created by bot" },
      headers: {
        "x-pad-author": "spoofed",
        "x-pad-client": "spoofed-client",
        "x-pad-caller": "spoofed-caller",
      },
    });
    expect(noteRes.status).toBe(201);
    const note = (await noteRes.json()) as {
      author: string;
      client: string | null;
      caller: string | null;
    };
    expect(note.author).toBe("backup-bot");
    expect(note.client).toBe("shortcut");
    expect(note.caller).toBe("ios");

    // Scope is enforced.
    expect((await asToken(created.token, "/api/users")).status).toBe(403);

    // Revoking immediately ends access.
    expect(
      (await asCookie(ownerCookie, `/api/tokens/${created.id}`, { method: "DELETE" })).status,
    ).toBe(204);
    expect((await asToken(created.token, "/api/notes")).status).toBe(401);
  });

  test("token with tokens:manage:self cannot widen scopes or extend expiry beyond itself", async () => {
    const parentRes = await asCookie(ownerCookie, "/api/tokens", {
      method: "POST",
      body: {
        name: "Scoped Manager",
        scopes: ["tokens:manage:self", "notes:read:self"],
        expires_in: "1d",
      },
    });
    expect(parentRes.status).toBe(201);
    const parent = (await parentRes.json()) as { token: string };

    // Wider scope refused.
    const wider = await asToken(parent.token, "/api/tokens", {
      method: "POST",
      body: {
        name: "Too Wide",
        scopes: ["notes:write:self"],
        expires_in: "1h",
      },
    });
    expect(wider.status).toBe(403);

    // Longer expiry refused.
    const longer = await asToken(parent.token, "/api/tokens", {
      method: "POST",
      body: {
        name: "Too Long",
        scopes: ["notes:read:self"],
        expires_in: "30d",
      },
    });
    expect(longer.status).toBe(403);

    // Narrower succeeds.
    const ok = await asToken(parent.token, "/api/tokens", {
      method: "POST",
      body: {
        name: "Reader",
        scopes: ["notes:read:self"],
        expires_in: "1h",
      },
    });
    expect(ok.status).toBe(201);
  });

  test("members cannot mint admin scopes, role demotion narrows live PATs, and removal revokes them", async () => {
    const roleId = "pat_editor_role";
    await server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) =>
          sql`INSERT INTO roles (id, name, position, scopes, created_at)
          VALUES (${roleId}, 'PAT Editor', 30, ${JSON.stringify(["notes:read:self", "notes:write:self", "tokens:manage:self"])}, ${new Date().toISOString()})`,
      ),
    );
    const editor = await inviteAndJoin("pat_editor", roleId);

    const forbidden = await asCookie(editor.cookie, "/api/tokens", {
      method: "POST",
      body: { name: "Admin Attempt", scopes: ["users:read:all"], expires_in: "1d" },
    });
    expect(forbidden.status).toBe(403);

    const madeRes = await asCookie(editor.cookie, "/api/tokens", {
      method: "POST",
      body: {
        name: "Editor Script",
        scopes: ["notes:read:self", "notes:write:self"],
        expires_in: "1d",
      },
    });
    expect(madeRes.status).toBe(201);
    const made = (await madeRes.json()) as { token: string };
    expect(
      (await asToken(made.token, "/api/notes", { method: "POST", body: { body: "ok" } })).status,
    ).toBe(201);

    // Demote role: live PAT loses notes:write:self immediately.
    await server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) =>
          sql`UPDATE roles SET scopes = ${JSON.stringify(["notes:read:self", "tokens:manage:self"])} WHERE id = ${roleId}`,
      ),
    );
    expect(
      (await asToken(made.token, "/api/notes", { method: "POST", body: { body: "no" } })).status,
    ).toBe(403);
    expect((await asToken(made.token, "/api/notes")).status).toBe(200);

    // Removing the user immediately revokes their PATs.
    expect(
      (await asCookie(ownerCookie, `/api/users/${editor.userId}`, { method: "DELETE" })).status,
    ).toBe(204);
    expect((await asToken(made.token, "/api/notes")).status).toBe(401);
  });
});

describe("a token limited to a tag", () => {
  const create = (body: Record<string, unknown>) =>
    asCookie(ownerCookie, "/api/tokens", {
      method: "POST",
      body: { name: "Blog", scopes: ["notes:read:self"], ...body },
    });

  test("reads the notes with the tag, and the lists say which", async () => {
    const made = await create({
      scopes: ["notes:read:self", "files:read:self"],
      limit: { tag: " #Status:Published " },
    });
    const { token, id, limit } = await made.json();
    expect([made.status, limit]).toEqual([201, { tag: "status:published" }]);
    const listed = await (await asCookie(ownerCookie, "/api/tokens")).json();
    expect(listed.find((t: { id: string }) => t.id === id).limit).toEqual(limit);

    const note = async (title: string, tags: string[]) => {
      const res = await asCookie(ownerCookie, "/api/notes", {
        method: "POST",
        body: { title, tags },
      });
      return (await res.json()).id as string;
    };
    const shown = await note("Shown", ["status:published"]);
    const hidden = await note("Hidden", ["status:draft"]);
    expect((await asToken(token, `/api/notes/${shown}`)).status).toBe(200);
    expect((await asToken(token, `/api/notes/${hidden}`)).status).toBe(404);
  });

  test("is refused with a scope it could never use, or a limit that isn't understood", async () => {
    const scopes = ["notes:read:self", "notes:write:self"];
    const other = await create({ scopes, limit: { tag: "blog" } });
    expect(other.status).toBe(400);
    expect((await other.json()).message).toContain("notes:write:self");
    for (const limit of [
      {},
      { tag: " " },
      { tag: "#" },
      { tag: 1 },
      "blog",
      { tag: "blog", space: "x" },
    ])
      expect([limit, (await create({ limit })).status]).toEqual([limit, 400]);
    expect((await (await create({ limit: null })).json()).limit).toBeNull();
  });

  test("isn't found by code that looks for the plain hash, nor used when its limit can't be read", async () => {
    const { token, id } = await (await create({ limit: { tag: "blog" } })).json();
    const kept = await server.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const plain =
          yield* sql`SELECT 1 FROM personal_tokens WHERE token_hash = ${hashOpaqueToken(token)}`;
        yield* sql`UPDATE personal_tokens SET "limit" = '{"tag":"blog","space":"x"}' WHERE id = ${id}`;
        return plain.length;
      }),
    );
    expect(kept).toBe(0);
    expect((await asToken(token, "/api/notes")).status).toBe(403);
    const listed = await (await asCookie(ownerCookie, "/api/tokens")).json();
    expect(listed.find((t: { id: string }) => t.id === id).scopes).toEqual([]);
  });
});
