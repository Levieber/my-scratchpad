// What a credential may do: every route names the scope it needs, and the one access check judges it.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { testServer, type TestServer } from "@test/support";
import { Glob } from "bun";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Redacted from "effect/Redacted";

import type { HttpError } from "@/server/http";
import { ANONYMOUS, type Credential, missingScope, resourceWith, runAs } from "@/server/resource";
import { isBearer } from "@/server/session";
import { type Scope, SCOPES } from "@/shared/scopes";

const TOKEN = "s3cret-token-for-tests";

describe("every route declares its scope", () => {
  const SCOPE = /^[a-z]+:[a-z]+:(self|others|all|public)$/;
  const files = [...new Glob("src/server/**/*.ts").scanSync(".")].filter(
    (f) => !f.endsWith("resource.ts"),
  );
  const calls = files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/\bresource\(\s*("[^"]+"),\s*(\S+)/g)].map(
      (m) => [file, m[1]!, m[2]!] as const,
    ),
  );

  test("the scan finds the routes", () => {
    expect(calls.length).toBeGreaterThan(40);
  });

  test("each route names a <resource>:<action>:<modifier> scope per method", () => {
    for (const [file, path, access] of calls) {
      const ok = access === "{" || SCOPE.test(access.replace(/[",]/g, ""));
      expect([file, path, ok]).toEqual([file, path, true]);
    }
  });

  test("every scope a route names is a listed one", () => {
    const named = new Set(
      files.flatMap((f) =>
        [...readFileSync(f, "utf8").matchAll(/"([a-z]+:[a-z]+:[a-z]+)"/g)].map((m) => m[1]!),
      ),
    );
    for (const scope of named) expect(SCOPES as readonly string[]).toContain(scope);
    for (const scope of SCOPES) expect(named.has(scope)).toBe(true);
  });

  test("a method with no scope is refused when the route is made", () => {
    const resource = resourceWith(undefined, {} as never);
    expect(() =>
      resource("/x", { GET: "notes:read:self" }, { GET: {} as never, POST: {} as never }),
    ).toThrow("POST /x declares no scope");
  });
});

describe("scopes match exactly", () => {
  test("a listed scope grants itself only; :all grants no :self", () => {
    const held = { scopes: new Set(["backups:read:all"] as const) };
    expect(missingScope(held, "backups:read:all")).toBeUndefined();
    expect(missingScope(held, "notes:read:self")).toBe("notes:read:self");
    expect(
      missingScope({ scopes: new Set(["notes:read:self"] as const) }, "backups:read:all"),
    ).toBe("backups:read:all");
  });

  test("the token and a session hold every scope", () => {
    for (const scope of SCOPES) expect(missingScope({ scopes: "all" }, scope)).toBeUndefined();
  });
});

describe("a credential with an author", () => {
  const seen: (string | undefined)[] = [];
  const handler = Effect.flatMap(HttpServerRequest.HttpServerRequest, (req) => {
    seen.push(req.headers["x-pad-author"]);
    return Effect.succeed(HttpServerResponse.empty());
  });
  const req = HttpServerRequest.fromWeb(
    new Request("http://x/", { headers: { "x-pad-author": "mallory" } }),
  );
  // The handler reads no route params, so a request is all it needs.
  const run = (credential: Credential, needed: Scope) =>
    runAs(credential, needed, handler, req) as Effect.Effect<unknown, HttpError>;

  test("writes as it, whatever X-Pad-Author says", async () => {
    await Effect.runPromise(
      Effect.provideService(
        run(
          {
            scopes: "all",
            writes: { author: "claude-code", client: "pad", caller: null, model: null },
          },
          "notes:read:self",
        ),
        HttpServerRequest.HttpServerRequest,
        req,
      ),
    );
    expect(seen).toEqual(["claude-code"]);
  });

  test("without the scope it is 403 naming the scope", async () => {
    const refused = await Effect.runPromise(
      Effect.flip(
        run(
          { scopes: new Set(), writes: { author: "x", client: null, caller: null, model: null } },
          "backups:read:all",
        ),
      ),
    );
    expect([refused.status, refused.code]).toEqual([403, "forbidden"]);
    expect(refused.message).toContain("backups:read:all");
  });
});

describe("the anonymous principal", () => {
  test("holds the :public scopes and nothing else", () => {
    expect(missingScope(ANONYMOUS, "health:read:public")).toBeUndefined();
    expect(missingScope(ANONYMOUS, "session:create:public")).toBeUndefined();
    for (const scope of SCOPES.filter((s) => !s.endsWith(":public")))
      expect(missingScope(ANONYMOUS, scope)).toBe(scope);
  });
});

describe("the bearer token", () => {
  const token = Redacted.make(TOKEN);
  test("is compared as a whole", () => {
    expect(isBearer(`Bearer ${TOKEN}`, token)).toBe(true);
    expect(isBearer(`Bearer ${TOKEN}x`, token)).toBe(false);
    expect(isBearer(`Bearer ${TOKEN.slice(1)}`, token)).toBe(false);
    expect(isBearer(TOKEN, token)).toBe(false);
    expect(isBearer("", token)).toBe(false);
  });
});

describe("401 and 403 over HTTP", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await testServer({ token: TOKEN });
  });
  afterAll(() => server.stop());

  const call = (headers: Record<string, string> = {}, path = "/api/backups") =>
    fetch(new URL(path, server.url), { headers });

  test("public routes need no credential, even a wrong one", async () => {
    expect((await call({}, "/api/health")).status).toBe(200);
    expect((await call({ authorization: "Bearer nope" }, "/api/health")).status).toBe(200);
  });

  test("no credential is 401, a wrong one is 401", async () => {
    expect((await call()).status).toBe(401);
    expect((await call({ authorization: "Bearer nope" })).status).toBe(401);
  });

  test("the token reaches the one :all route", async () => {
    expect((await call({ authorization: `Bearer ${TOKEN}` })).status).not.toBe(401);
    expect((await call({ authorization: `Bearer ${TOKEN}` })).status).not.toBe(403);
  });

  test("every operation of the served description names its scope", async () => {
    const doc = await (await call({}, "/openapi.json")).json();
    for (const [path, ops] of Object.entries<Record<string, any>>(doc.paths))
      for (const [method, op] of Object.entries(ops).filter(([m]) => m !== "parameters")) {
        expect([path, method, typeof op["x-pad-scope"] === "string"]).toEqual([path, method, true]);
      }
    expect(doc.paths["/api/backups"].get["x-pad-scope"]).toBe("backups:read:all");
  });

  test("a signed-in browser is judged the same way", async () => {
    const res = await fetch(new URL("/api/session", server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: TOKEN }),
    });
    const cookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
    const got = await call({ cookie }, "/api/notes");
    expect(got.status).toBe(200);
  });
});
