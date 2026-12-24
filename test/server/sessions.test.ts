// Signing a browser in: a session cookie in place of the token.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ensureTestOwner, TEST_OWNER, testServer, testStore, type TestServer } from "@test/support";
import * as Effect from "effect/Effect";

import { Store } from "@/app/storage/store";
import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";

const TOKEN = "s3cret-token-for-tests";
let server: TestServer;

beforeAll(async () => {
  server = await testServer({ token: TOKEN });
  await ensureTestOwner(server);
});
afterAll(() => server.stop());

type Init = { method?: string; body?: unknown; headers?: Record<string, string> };

const call = (path: string, { method = "GET", body, headers = {} }: Init = {}) =>
  fetch(new URL(path, server.url), {
    method,
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

const signIn = async (headers: Record<string, string> = {}) => {
  const res = await call("/api/session", { method: "POST", body: TEST_OWNER, headers });
  expect(res.status).toBe(204);
  return res.headers.getSetCookie()[0]!.split(";")[0]!;
};

/** A request as the PWA sends it: the cookie, and the Origin a browser adds to writes. */
const as = (cookie: string, path: string, init: Init = {}) =>
  call(path, {
    ...init,
    headers: { cookie, origin: server.url.origin, ...init.headers },
  });

const errorOf = async (res: Response) => [res.status, (await res.json()).error];

describe("POST /api/session", () => {
  test("sets an HttpOnly, SameSite=Strict cookie, not Secure on loopback", async () => {
    const res = await call("/api/session", { method: "POST", body: TEST_OWNER });
    expect(res.status).toBe(204);
    const [cookie] = res.headers.getSetCookie();
    expect(cookie).toStartWith("pad_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=2592000");
    expect(cookie).not.toContain("Secure");
    expect(cookie).not.toContain(TOKEN);
  });

  test("is Secure for a page served over https", async () => {
    const res = await call("/api/session", {
      method: "POST",
      body: TEST_OWNER,
      headers: { origin: `https://${server.url.host}` },
    });
    expect(res.headers.getSetCookie()[0]).toContain("Secure");
  });

  test("is Secure on a request naming no Origin when the public URL is https", async () => {
    const behind = await testServer({ token: TOKEN, publicUrl: "https://pad.example.com" });
    await ensureTestOwner(behind);
    const res = await fetch(new URL("/api/session", behind.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(TEST_OWNER),
    });
    expect(res.headers.getSetCookie()[0]).toContain("Secure");
    await behind.stop();
  });

  test("reads no more than credentials need from someone not yet known", async () => {
    const body = { ...TEST_OWNER, padding: "x".repeat(20_000) };
    const res = await call("/api/session", { method: "POST", body });
    expect(await errorOf(res)).toEqual([413, "payloadTooLarge"]);
  });

  test("refuses a wrong password, missing fields, legacy token body, and another site's page", async () => {
    const post = (body: unknown, headers?: Record<string, string>) =>
      call("/api/session", { method: "POST", body, ...(headers && { headers }) });
    expect(await errorOf(await post({ username: TEST_OWNER.username, password: "wrong" }))).toEqual(
      [401, "unauthorized"],
    );
    expect(await errorOf(await post({ token: TOKEN }))).toEqual([400, "invalidBody"]);
    expect(await errorOf(await post({}))).toEqual([400, "invalidBody"]);
    expect(await errorOf(await post(TEST_OWNER, { origin: "https://evil.example" }))).toEqual([
      403,
      "forbidden",
    ]);
  });
});

describe("a session", () => {
  test("does what the token does, and writes as human", async () => {
    const cookie = await signIn();
    const res = await as(cookie, "/api/notes", {
      method: "POST",
      body: { title: "By cookie" },
      headers: { "x-pad-author": "claude" },
    });
    expect(res.status).toBe(201);
    expect((await res.json()).author).toBe("human");
    expect((await as(cookie, "/api/export")).status).toBe(200);
  });

  test("answers its expiry", async () => {
    const cookie = await signIn();
    const { expires_at } = await (await as(cookie, "/api/session")).json();
    const days = (Date.parse(expires_at) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
    const bearer = await call("/api/session", { headers: { authorization: `Bearer ${TOKEN}` } });
    expect(await errorOf(bearer)).toEqual([401, "unauthorized"]);
    const wrong = await as(cookie, "/api/session", { headers: { authorization: "Bearer wrong" } });
    expect(await errorOf(wrong)).toEqual([401, "unauthorized"]);
  });

  test.each([
    ["no Origin", undefined],
    ["another site's", "https://evil.example"],
    ["the opaque one", "null"],
  ])("can't change data with %s Origin", async (_, origin) => {
    const cookie = await signIn();
    const res = await call("/api/notes", {
      method: "POST",
      body: { title: "Forged" },
      headers: { cookie, ...(origin && { origin }) },
    });
    expect(await errorOf(res)).toEqual([403, "forbidden"]);
    expect((await call("/api/notes", { headers: { cookie } })).status).toBe(200);
    const out = await call("/api/session", { method: "DELETE", headers: { cookie } });
    expect(out.status).toBe(403);
  });

  test.each([
    ["cross-site", 403],
    ["same-site", 403],
    ["same-origin", 201],
    ["none", 201],
  ])("handles Sec-Fetch-Site: %s on cookie writes", async (site, expected) => {
    const cookie = await signIn();
    const res = await call("/api/notes", {
      method: "POST",
      body: { title: `Fetch metadata ${site}` },
      headers: { cookie, "sec-fetch-site": site },
    });
    expect(res.status).toBe(expected);
  });

  test("caps regular request bodies by default at 2 MiB", async () => {
    const res = await call("/api/notes", {
      method: "POST",
      body: { title: "Too big", body: "x".repeat(2 * 1024 * 1024 + 1024) },
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(await errorOf(res)).toEqual([413, "payloadTooLarge"]);
  });

  test("takes the app's own host over https, as behind a proxy that ends TLS", async () => {
    const cookie = await signIn();
    const res = await as(cookie, "/api/notes", {
      method: "POST",
      body: { title: "Proxied" },
      headers: { origin: `https://${server.url.host}` },
    });
    expect(res.status).toBe(201);
  });

  test("leaves a bearer token's writes free of the Origin and Fetch Metadata check", async () => {
    const res = await call("/api/notes", {
      method: "POST",
      body: { title: "From a script" },
      headers: {
        authorization: `Bearer ${TOKEN}`,
        origin: "https://evil.example",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(res.status).toBe(201);
  });

  test("leaves a poll's ETag standing", async () => {
    const cookie = await signIn();
    const first = await as(cookie, "/api/notes");
    const second = await as(cookie, "/api/notes", {
      headers: { "if-none-match": first.headers.get("etag")! },
    });
    expect(second.status).toBe(304);
  });

  test("ends on sign out, which clears the cookie", async () => {
    const cookie = await signIn();
    const out = await as(cookie, "/api/session", { method: "DELETE" });
    expect(out.status).toBe(204);
    expect(out.headers.getSetCookie()[0]).toMatch(/^pad_session=;.*Max-Age=0/);
    expect(await errorOf(await as(cookie, "/api/notes"))).toEqual([401, "unauthorized"]);
    expect((await as(cookie, "/api/session", { method: "DELETE" })).status).toBe(204);
  });

  test("is listed by device, and signed out from another one", async () => {
    const mine = await signIn({ "user-agent": "Mine/1.0" });
    const theirs = await signIn({ "user-agent": "Theirs/1.0" });
    const list = async () =>
      (await (await as(mine, "/api/sessions")).json()) as {
        id: string;
        user_agent: string;
        current: boolean;
      }[];
    const all = await list();
    expect(all.find((s) => s.current)?.user_agent).toBe("Mine/1.0");
    expect(JSON.stringify(all)).not.toContain(theirs.split("=")[1]!);
    const other = all.find((s) => s.user_agent === "Theirs/1.0")!;
    expect((await as(mine, `/api/sessions/${other.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await as(theirs, "/api/notes")).status).toBe(401);
    expect(
      await errorOf(await as(mine, `/api/sessions/${other.id}`, { method: "DELETE" })),
    ).toEqual([404, "sessionNotFound"]);
  });

  test("is stored hashed", async () => {
    const value = (await signIn()).split("=")[1]!;
    const stored = await server.run(Effect.flatMap(Store, (s) => s.useSession(value)));
    expect(stored).toMatchObject({ _tag: "None" });
  });

  test("persists across restarts with SHA-256 hashing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pad-sessions-"));
    const db = join(dir, "pad.db");
    const before = await testServer({ token: TOKEN, db });
    await ensureTestOwner(before);
    const res = await fetch(new URL("/api/session", before.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(TEST_OWNER),
    });
    const cookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
    await before.stop();
    const after = await testServer({ token: "rotated", db });
    const read = await fetch(new URL("/api/notes", after.url), { headers: { cookie } });
    expect(read.status).toBe(200);
    await after.stop();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("expiry", () => {
  test("30 days without use, counted again from each use", async () => {
    const store = await testStore();
    const make = <A>(f: (s: Store["Service"]) => Effect.Effect<A>) =>
      store.run(Effect.flatMap(Store, f));
    const day = 86_400_000;
    await make((s) => Effect.orDie(s.setupOwner({ username: "someone", passwordHash: "checked" })));
    await make((s) => s.createSession("hash", "agent", DEFAULT_OWNER_ID, "checked"));
    await store.advance(29 * day);
    expect(await make((s) => s.useSession("hash"))).toMatchObject({ _tag: "Some" });
    await store.advance(29 * day);
    expect(await make((s) => s.useSession("hash"))).toMatchObject({ _tag: "Some" });
    await store.advance(30 * day);
    expect(await make((s) => s.useSession("hash"))).toMatchObject({ _tag: "None" });
    await store.dispose();
  });
});

describe("a server without PAD_TOKEN", () => {
  test("has nothing to sign in to", async () => {
    const open = await testServer();
    const at = (path: string, init?: RequestInit) => fetch(new URL(path, open.url), init);
    const res = await at("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(TEST_OWNER),
    });
    expect([res.status, res.headers.getSetCookie()]).toEqual([204, []]);
    expect(await (await at("/api/sessions")).json()).toEqual([]);
    await open.stop();
  });
});
