import { afterEach, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { hashOpaqueToken } from "@/modules/access/server/auth";
import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";
import { LINK_HEADER } from "@/shared/domain/pages";
import { isRuleName } from "@/shared/domain/rules";
import { requestIdOf } from "@/shared/server/observability";

let server: TestServer | undefined;

afterEach(async () => {
  await server?.stop();
  server = undefined;
});

const get = async (path: string, headers: Record<string, string> = {}) => {
  server ??= await testServer({ token: "s3cret" });
  return fetch(new URL(path, server.url), { headers });
};

const requestLines = () => (server?.logs ?? []).filter((l) => l.message === "request");

describe("request ids", () => {
  test("the platform's id is used, then the caller's, else one is made up", () => {
    expect(requestIdOf({ "x-railway-request-id": "rw-1", "x-request-id": "mine" })).toBe("rw-1");
    expect(requestIdOf({ "x-request-id": "mine" })).toBe("mine");
    expect(requestIdOf({})).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("an id that isn't plainly an id is replaced, not logged", () => {
    for (const bad of ['a"b', "two words", "x".repeat(200), "line\nbreak"])
      expect(requestIdOf({ "x-request-id": bad })).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("every response carries the id, errors and unknown paths too", async () => {
    const ok = await get("/api/health", { "x-request-id": "abc-1" });
    expect(ok.headers.get("x-request-id")).toBe("abc-1");
    for (const path of ["/api/notes", "/api/nope"]) {
      const res = await get(path);
      expect([path, res.headers.get("x-request-id")?.length]).toEqual([path, 36]);
    }
  });
});

describe("request logs", () => {
  test("one line per request, with the id, method, route, status and duration", async () => {
    const res = await get("/api/tags", { authorization: "Bearer s3cret", "x-request-id": "r-7" });
    expect(res.status).toBe(200);
    const [line, ...others] = requestLines();
    expect(others).toEqual([]);
    expect(line?.level).toBe("INFO");
    expect(line?.annotations).toMatchObject({
      requestId: "r-7",
      method: "GET",
      route: "/api/tags",
      status: 200,
    });
    const { durationMs, dbMs } = line!.annotations as { durationMs: number; dbMs: number };
    expect(dbMs).toBeGreaterThan(0);
    // Both are rounded, the total to the millisecond.
    expect(dbMs).toBeLessThanOrEqual(durationMs + 1);
  });

  test("neither the query string nor the token is logged", async () => {
    await get("/api/notes?q=my+private+search", { authorization: "Bearer s3cret" });
    const text = JSON.stringify(server?.logs);
    expect(text).toContain("/api/notes");
    expect(text).not.toContain("private");
    expect(text).not.toContain("s3cret");
  });

  test("path-secret share and invite endpoints are gone and never log the token", async () => {
    const owner = { authorization: "Bearer s3cret", "content-type": "application/json" };
    server = await testServer({ token: "s3cret" });
    const created = await fetch(new URL("/api/notes", server.url), {
      method: "POST",
      headers: owner,
      body: JSON.stringify({ body: "# Shared" }),
    });
    const { id } = (await created.json()) as { id: string };
    const shared = await fetch(new URL(`/api/notes/${id}/share`, server.url), {
      method: "POST",
      headers: owner,
    });
    const { share } = (await shared.json()) as { share: { token: string } };

    const before = server.logs.length;
    const unknown = "x".repeat(43);
    expect((await get("/api/shared/note", { [LINK_HEADER]: share.token })).status).toBe(200);
    expect((await get("/api/shared/note", { [LINK_HEADER]: unknown })).status).toBe(404);
    expect((await get(`/api/shared/${share.token}`)).status).toBe(404);
    expect((await get(`/api/invites/preview/${unknown}`)).status).toBe(404);
    expect(
      (await fetch(new URL(`/api/invites/${unknown}/accept`, server.url), { method: "POST" }))
        .status,
    ).toBe(404);

    const lines = requestLines().slice(-5);
    expect(lines.map((l) => [l.annotations["route"], l.annotations["status"]])).toEqual([
      ["/api/shared/note", 200],
      ["/api/shared/note", 404],
      ["*", 404],
      ["*", 404],
      ["*", 404],
    ]);
    const text = JSON.stringify(server.logs.slice(before));
    expect(text).not.toContain(share.token);
    expect(text).not.toContain(unknown);
  });

  test("a link's secret sent in its header is never logged, whatever the answer", async () => {
    server = await testServer({ token: "s3cret" });
    const secret = "y".repeat(43);
    const headers = { [LINK_HEADER]: secret };
    expect((await get("/api/shared/note", headers)).status).toBe(404);
    expect((await get("/api/invites/preview", headers)).status).toBe(404);
    const accept = new URL("/api/invites/accept", server.url);
    expect((await fetch(accept, { method: "POST", headers })).status).toBeGreaterThanOrEqual(400);
    expect((await get("/api/password-resets/preview", headers)).status).toBe(404);
    const reset = new URL("/api/password-resets/accept", server.url);
    expect((await fetch(reset, { method: "POST", headers })).status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(server.logs)).not.toContain(secret);
  });

  test("a refused request is logged with its status, error code and rule", async () => {
    await get("/api/notes");
    await get("/api/notes?tz=my-private-zone", { authorization: "Bearer s3cret" });
    await get("/api/nope/my-private-page");
    const [unsigned, invalid, unknown] = requestLines().map((l) => l.annotations);
    expect(unsigned).toMatchObject({ status: 401, code: "unauthorized" });
    expect(unsigned).not.toHaveProperty("rule");
    expect(invalid).toMatchObject({ status: 400, code: "invalidParam" });
    expect(isRuleName(invalid?.["rule"] as string)).toBe(true);
    expect(unknown).toMatchObject({ status: 404, code: "notFound", route: "*" });
  });

  test("an OAuth refusal is logged with the protocol's own code", async () => {
    server = await testServer({ token: "s3cret" });
    await fetch(new URL("/oauth/token", server.url), {
      method: "POST",
      body: new URLSearchParams({ grant_type: "my-private-grant" }),
    });
    expect(requestLines()[0]?.annotations).toMatchObject({
      route: "/oauth/token",
      code: "invalid_client",
    });
  });

  test("the client and the operation are logged only when known", async () => {
    const auth = { authorization: "Bearer s3cret" };
    await get("/api/tags", { ...auth, "x-pad-client": "pad", "x-pad-operation": "ls" });
    await get("/api/tags", {
      ...auth,
      "x-pad-client": "my private client",
      "x-pad-operation": "ls my private search",
    });
    await get("/api/tags", auth);
    const [known, made, silent] = requestLines().map((l) => l.annotations);
    expect(known).toMatchObject({ client: "pad", operation: "ls" });
    expect(made).toMatchObject({ client: "unknown", operation: "unknown" });
    expect(silent).toMatchObject({ client: "unknown" });
    expect(silent).not.toHaveProperty("operation");
  });

  test("nothing of a note, a search, an account or a token reaches the log", async () => {
    server = await testServer({ token: "s3cret" });
    const headers = { authorization: "Bearer s3cret", "content-type": "application/json" };
    const send = (method: string, path: string, body?: unknown) =>
      fetch(new URL(path, server!.url), {
        method,
        headers,
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    const secret = "zebra";
    const made = await send("POST", "/api/notes", {
      title: `${secret} title`,
      body: `${secret} body\n\namount: 3`,
      tags: [`${secret}-tag`],
    });
    const { id } = (await made.json()) as { id: string };
    await send("GET", `/api/notes?q=${secret}&tag=${secret}-tag`);
    await send("GET", `/api/notes/${id}/properties/${secret}/history`);
    await send("GET", `/api/notes/${secret}`);
    await send("GET", `/api/totals?total=${secret}(`);
    await send("POST", `/api/notes/${id}/replace`, { edits: [{ old: secret, new: "x" }] });
    await send("PATCH", `/api/notes/${id}`, { parent_id: secret });
    await send("DELETE", `/api/notes/${id}`);

    expect(requestLines()).toHaveLength(8);
    const text = JSON.stringify(server.logs);
    for (const hidden of [secret, id, DEFAULT_OWNER_ID, "s3cret", hashOpaqueToken("s3cret")])
      expect([hidden, text.includes(hidden)]).toEqual([hidden, false]);
    // Only these fields: one added later has to be weighed here first.
    const logged = new Set(requestLines().flatMap((l) => Object.keys(l.annotations)));
    expect([...logged].toSorted()).toEqual(
      [
        "requestId",
        "method",
        "route",
        "status",
        "code",
        "rule",
        "client",
        "durationMs",
        "dbMs",
      ].toSorted(),
    );
  });

  test("a healthy health check stays out of the log", async () => {
    await get("/api/health");
    expect(requestLines()).toEqual([]);
  });
});

describe("health check", () => {
  test("is open, and says ok while the database answers", async () => {
    const res = await get("/api/health");
    expect([res.status, await res.json()]).toEqual([200, { ok: true, version: "dev" }]);
  });

  test("answers 503 and logs the driver's error while the database doesn't", async () => {
    server = await testServer();
    await server.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`DROP TABLE notes`;
      }),
    );
    const res = await get("/api/health", { "x-request-id": "h-1" });
    const body = (await res.json()) as { error: string; message: string };
    expect([res.status, body.error]).toEqual([503, "unavailable"]);
    // The body says that it failed, never why.
    expect(JSON.stringify(body)).not.toContain("notes");

    // The log has the cause chain, down to the driver's own code.
    const failure = server.logs.find(
      (l) => Array.isArray(l.message) && l.message[0] === "database unavailable",
    );
    expect(failure?.level).toBe("ERROR");
    expect(failure?.annotations).toMatchObject({ requestId: "h-1" });
    expect(JSON.stringify(failure?.message)).toContain("SQLITE_ERROR");
    expect(requestLines()[0]?.annotations).toMatchObject({
      route: "/api/health",
      status: 503,
      code: "unavailable",
    });
  });
});
