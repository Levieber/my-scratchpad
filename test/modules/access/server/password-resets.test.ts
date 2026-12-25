// Password reset links: who may make one and for whom, that a link works once and for an hour, and
// that using it touches one account.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import {
  ensureTestOwner,
  ownerSessionCookies,
  TEST_OWNER,
  testServer,
  type TestServer,
} from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { Store } from "@/app/storage/store";
import { GRANTABLE_SCOPES } from "@/modules/access/domain/oauth";
import { hashPassword } from "@/modules/access/server/auth";
import { LINK_HEADER } from "@/shared/domain/pages";

const OLD = "correct-horse-battery";
const NEW = "a-brand-new-password";

let server: TestServer;
let owner: string;
let hash: string;
let calls = 0;

const cookieOf = (res: Response) => res.headers.getSetCookie()[0]!.split(";")[0]!;

beforeAll(async () => {
  server = await testServer({ token: "reset-test-token" });
  await ensureTestOwner(server);
  owner = cookieOf(await ownerSessionCookies(server));
  hash = await hashPassword(OLD);
});
afterAll(() => server.stop());

type Init = { method?: string; body?: unknown; headers?: Record<string, string> };

// Each call from an address of its own, so only the test of the limit meets it.
const call = (path: string, { method = "GET", body, headers = {} }: Init = {}) =>
  fetch(new URL(path, server.url), {
    method,
    headers: {
      "x-forwarded-for": `10.0.${(calls >> 8) & 255}.${calls++ & 255}`,
      ...(body !== undefined && { "content-type": "application/json" }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

const as = (cookie: string, path: string, init: Init = {}) =>
  call(path, { ...init, headers: { cookie, origin: server.url.origin, ...init.headers } });

const signIn = (username: string, password: string) =>
  call("/api/session", { method: "POST", body: { username, password } });

const refusal = async (res: Response) => [res.status, (await res.json()).error];

/** An account with the old password, straight in the database. */
const account = (username: string, role = "member") =>
  server.run(
    Effect.gen(function* () {
      const store = yield* Store;
      const sql = yield* SqlClient.SqlClient;
      const { id } = yield* store.createUser(username, role);
      yield* sql`UPDATE users SET username = ${username}, password_hash = ${hash} WHERE id = ${id}`;
      return id;
    }),
  );

const change = (statement: (sql: SqlClient.SqlClient) => Effect.Effect<unknown, unknown>) =>
  server.run(Effect.flatMap(SqlClient.SqlClient, statement) as Effect.Effect<unknown>);

const ask = (cookie: string, id: string) =>
  as(cookie, `/api/users/${id}/password-reset`, { method: "POST" });

const linkFor = async (id: string, cookie = owner) => {
  const res = await ask(cookie, id);
  expect(res.status).toBe(200);
  return (await res.json()) as { token: string; url: string; expires_at: string };
};

const preview = (token: string) =>
  call("/api/password-resets/preview", { headers: { [LINK_HEADER]: token } });

const accept = (token: string, password: unknown = NEW, headers = {}) =>
  call("/api/password-resets/accept", {
    method: "POST",
    headers: { [LINK_HEADER]: token, ...headers },
    body: { password },
  });

describe("a password reset link", () => {
  test("sets the password, signs out the account's sessions and signs in, for that account alone", async () => {
    const [ana] = [await account("ana"), await account("ben")];
    const sessions = [cookieOf(await signIn("ana", OLD)), cookieOf(await signIn("ana", OLD))];
    const ben = cookieOf(await signIn("ben", OLD));

    const link = await linkFor(ana);
    expect(link.url).toBe(`${server.url.origin}/reset#${link.token}`);
    expect(await (await preview(link.token)).json()).toEqual({
      username: "ana",
      expires_at: link.expires_at,
      status: "valid",
    });
    // Nothing changes until it is used.
    expect((await as(sessions[0]!, "/api/notes")).status).toBe(200);

    const used = await accept(link.token);
    expect(used.status).toBe(204);
    expect((await as(cookieOf(used), "/api/notes")).status).toBe(200);
    for (const cookie of sessions) expect((await as(cookie, "/api/notes")).status).toBe(401);
    expect((await signIn("ana", OLD)).status).toBe(401);
    expect((await signIn("ana", NEW)).status).toBe(204);
    expect((await as(ben, "/api/notes")).status).toBe(200);
    expect((await signIn("ben", OLD)).status).toBe(204);
    expect((await signIn(TEST_OWNER.username, TEST_OWNER.password)).status).toBe(204);
  }, 30_000);

  test("works once, even when used twice at the same moment", async () => {
    const { token } = await linkFor(await account("cleo"));
    const both = await Promise.all([accept(token), accept(token, "another-long-password")]);
    expect(both.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([204, 410]);
    expect(await refusal(await accept(token))).toEqual([410, "resetExpired"]);
    expect((await (await preview(token)).json()).status).toBe("used");
  });

  test("lasts an hour, and is refused altered or missing", async () => {
    const id = await account("dan");
    const { token, expires_at } = await linkFor(id);
    const lasts = Date.parse(expires_at) - Date.now();
    expect(lasts).toBeGreaterThan(59 * 60_000);
    expect(lasts).toBeLessThanOrEqual(60 * 60_000);
    const altered = (token[0] === "A" ? "B" : "A") + token.slice(1);
    for (const wrong of [altered, ""]) {
      expect(await refusal(await preview(wrong))).toEqual([404, "resetNotFound"]);
      expect(await refusal(await accept(wrong))).toEqual([404, "resetNotFound"]);
    }
    const past = new Date(Date.now() - 1).toISOString();
    await change(
      (sql) => sql`UPDATE password_resets SET expires_at = ${past} WHERE user_id = ${id}`,
    );
    expect(await refusal(await accept(token))).toEqual([410, "resetExpired"]);
    expect((await signIn("dan", OLD)).status).toBe(204);
  });

  test("ends when a newer one is made, the password is changed, or the account is removed", async () => {
    const id = await account("eva");
    const first = await linkFor(id);
    const second = await linkFor(id);
    expect(await refusal(await accept(first.token))).toEqual([404, "resetNotFound"]);
    const changed = await as(cookieOf(await signIn("eva", OLD)), "/api/account/password", {
      method: "PUT",
      body: { current_password: OLD, new_password: NEW },
    });
    expect(changed.status).toBe(204);
    expect(await refusal(await accept(second.token))).toEqual([404, "resetNotFound"]);

    const third = await linkFor(id);
    await as(owner, `/api/users/${id}`, { method: "DELETE" });
    await as(owner, `/api/users/${id}/restore`, { method: "POST" });
    expect(await refusal(await accept(third.token))).toEqual([404, "resetNotFound"]);
  });

  test("is listed without its secret while it can be used, and revoked by someone above its account", async () => {
    const [low, admin] = [await account("mel"), await account("nico", "admin")];
    const [member, peer] = [
      cookieOf(await signIn("mel", OLD)),
      cookieOf(await signIn("nico", OLD)),
    ];
    const { token } = await linkFor(low, peer);
    // As the server's command makes one, for an account nobody ranks above.
    const fromServer = (id: string) =>
      server.run(
        Effect.flatMap(Store, (store) =>
          store.createReset({ user_id: id, token_hash: `server-${id}`, created_by: null }),
        ),
      );
    await fromServer(admin);
    const listed = async (cookie: string) => {
      const text = await (await as(cookie, "/api/password-resets")).text();
      expect(text).not.toContain(token);
      return (JSON.parse(text) as { user_id: string; created_by_name: string | null }[]).filter(
        ({ user_id }) => user_id === low || user_id === admin,
      );
    };
    const revoke = (cookie: string, id: string) =>
      as(cookie, `/api/users/${id}/password-reset`, { method: "DELETE" });

    // Nobody sees a link to an account of their own rank, but for their own.
    expect(await listed(owner)).toMatchObject([{ user_id: low }]);
    const own = (await listed(peer)).find(({ user_id }) => user_id === admin);
    expect(own).toMatchObject({ created_by_name: null });
    expect(await refusal(await as(member, "/api/password-resets"))).toEqual([403, "forbidden"]);
    expect(await refusal(await revoke(member, low))).toEqual([403, "forbidden"]);
    expect(await refusal(await revoke(owner, admin))).toEqual([403, "forbidden"]);
    expect(await refusal(await revoke(owner, "nobody"))).toEqual([404, "userNotFound"]);
    expect((await preview(token)).status).toBe(200);

    expect((await revoke(peer, admin)).status).toBe(204);
    expect((await revoke(owner, low)).status).toBe(204);
    expect(await listed(peer)).toEqual([]);
    expect(await refusal(await accept(token))).toEqual([404, "resetNotFound"]);
    expect((await signIn("mel", OLD)).status).toBe(204);
    expect(await refusal(await revoke(owner, low))).toEqual([404, "resetNotFound"]);

    // A used or expired link is over: neither is listed, and a used one still says it was used.
    const used = await linkFor(low);
    await accept(used.token);
    expect(await listed(owner)).toEqual([]);
    expect(await refusal(await revoke(owner, low))).toEqual([404, "resetNotFound"]);
    expect(await refusal(await accept(used.token))).toEqual([410, "resetExpired"]);
    await linkFor(low);
    const past = new Date(Date.now() - 1).toISOString();
    await change(
      (sql) => sql`UPDATE password_resets SET expires_at = ${past} WHERE user_id = ${low}`,
    );
    expect(await listed(owner)).toEqual([]);
  }, 30_000);

  test("ends when whoever made it is removed or no longer ranks above the account", async () => {
    const [low, admin] = [await account("finn"), await account("gwen", "admin")];
    const gwen = cookieOf(await signIn("gwen", OLD));
    const { token } = await linkFor(low, gwen);
    const status = async () => (await preview(token)).status;
    await change((sql) => sql`UPDATE users SET role_id = 'member' WHERE id = ${admin}`);
    expect(await status()).toBe(404);
    await change((sql) => sql`UPDATE users SET role_id = 'admin' WHERE id = ${admin}`);
    expect(await status()).toBe(200);
    await change((sql) => sql`UPDATE users SET deleted_at = '2026-01-01' WHERE id = ${admin}`);
    expect(await status()).toBe(404);
  });

  test("is made only by someone who ranks above the account and holds the scope", async () => {
    const [low, peer] = [await account("hugo"), await account("ines", "admin")];
    const member = cookieOf(await signIn("hugo", OLD));
    const { id: self } = (await (await as(owner, "/api/users")).json()).find(
      (u: { username: string }) => u.username === TEST_OWNER.username,
    );
    expect(await refusal(await ask(member, low))).toEqual([403, "forbidden"]);
    expect(await refusal(await ask(owner, peer))).toEqual([403, "forbidden"]);
    expect(await refusal(await ask(owner, self))).toEqual([403, "forbidden"]);
    expect(await refusal(await ask(owner, "nobody"))).toEqual([404, "userNotFound"]);
    expect((await call(`/api/users/${low}/password-reset`, { method: "POST" })).status).toBe(401);
    // A connected app could sign in as anyone below its person.
    expect(GRANTABLE_SCOPES).not.toContain("users:reset:all");
  });

  test("refuses a bad password or another site's page, and stays usable", async () => {
    const { token } = await linkFor(await account("jon"));
    for (const bad of ["short", "x".repeat(129), 1234567890])
      expect(await refusal(await accept(token, bad))).toEqual([400, "invalidBody"]);
    const elsewhere = { origin: "https://elsewhere.example" };
    expect(await refusal(await accept(token, NEW, elsewhere))).toEqual([403, "forbidden"]);
    expect((await accept(token)).status).toBe(204);
  });

  test("lets in someone whose wrong guesses had locked the sign-in", async () => {
    const { token } = await linkFor(await account("kim"));
    for (let i = 0; i < 10; i++) await signIn("kim", "not-the-password");
    expect((await signIn("kim", OLD)).status).toBe(429);
    expect((await accept(token)).status).toBe(204);
    expect((await signIn("kim", NEW)).status).toBe(204);
  }, 30_000);

  test("limits attempts from one address, whatever token they try", async () => {
    const from = { "x-forwarded-for": "192.0.2.7" };
    const statuses = await Promise.all(
      Array.from({ length: 20 }, (_, i) => accept(`guess-${i}`, NEW, from).then((r) => r.status)),
    );
    expect(statuses.filter((s) => s === 404)).toHaveLength(15);
    expect(statuses.filter((s) => s === 429)).toHaveLength(5);
  }, 30_000);

  test("is stored hashed, and the log says who made and used it but never its secret", async () => {
    const id = await account("lia");
    const { token } = await linkFor(id);
    const stored = await change((sql) => sql`SELECT * FROM password_resets WHERE user_id = ${id}`);
    expect(JSON.stringify(stored)).not.toContain(token);
    await accept(token);
    const logs = JSON.stringify(server.logs);
    expect(logs).toContain("password reset link created");
    expect(logs).toContain(id);
    for (const secret of [token, NEW]) expect(logs).not.toContain(secret);
  });
});
