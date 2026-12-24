// Changing one's own password: it takes the current one, ends every other browser's session, leaves
// other accounts and connected programs alone, and can't be guessed through a session left open.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

import { ownerSessionCookies, testServer, type TestServer, testStore } from "@test/support";
import * as Effect from "effect/Effect";

import { Store } from "@/app/storage/store";
import { LINK_HEADER } from "@/shared/domain/pages";

const TOKEN = "password-test-token";
const FIRST = "correct-horse-battery";
const NEXT = "staple-battery-horse";

let server: TestServer;
let owner: string;
let people = 0;

const cookieOf = (res: Response) => res.headers.getSetCookie()[0]!.split(";")[0]!;

const call = (path: string, cookie = "", method = "GET", body?: unknown, headers = {}) =>
  fetch(new URL(path, server.url), {
    method,
    headers: {
      origin: server.url.origin,
      ...(cookie && { cookie }),
      ...(body !== undefined && { "content-type": "application/json" }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

const signIn = (username: string, password: string) =>
  call("/api/session", "", "POST", { username, password });

const change = (cookie: string, current_password: unknown, new_password: unknown, headers = {}) =>
  call("/api/account/password", cookie, "PUT", { current_password, new_password }, headers);

const answer = async (res: Response) => {
  const said = (await res.json()) as { error: string; rule?: string };
  return [res.status, said.error, said.rule];
};

/** A new member: a person of their own, so no test spends another's attempts. */
let person: { username: string; cookie: string };
const join = async () => {
  const username = `person${++people}`;
  const invited = await call("/api/invites", owner, "POST", { role_id: "member" });
  const { token } = (await invited.json()) as { token: string };
  const joined = await call(
    "/api/invites/accept",
    "",
    "POST",
    {
      username,
      password: FIRST,
    },
    { [LINK_HEADER]: token },
  );
  expect(joined.status).toBe(201);
  return { username, cookie: cookieOf(joined) };
};

beforeAll(async () => {
  server = await testServer({ token: TOKEN });
  owner = cookieOf(await ownerSessionCookies(server));
});
afterAll(() => server.stop());
beforeEach(async () => {
  person = await join();
});

test("the new password signs in, and the one before no longer does", async () => {
  expect((await change(person.cookie, FIRST, NEXT)).status).toBe(204);
  expect((await signIn(person.username, FIRST)).status).toBe(401);
  expect((await signIn(person.username, NEXT)).status).toBe(204);
});

test("signs the person's other browsers out, and nobody else", async () => {
  const other = cookieOf(await signIn(person.username, FIRST));
  expect((await change(person.cookie, FIRST, NEXT)).status).toBe(204);
  expect((await call("/api/session", person.cookie)).status).toBe(200);
  expect((await call("/api/session", other)).status).toBe(401);
  expect((await call("/api/session", owner)).status).toBe(200);
});

test("access tokens keep working, and none changes the password without knowing it", async () => {
  const tokenFor = async (...scopes: string[]) => {
    const body = { name: "script", scopes, author: "human", expires_in: "1h" };
    const made = await call("/api/tokens", person.cookie, "POST", body);
    const { token } = (await made.json()) as { token: string };
    return { authorization: `Bearer ${token}` };
  };
  const reader = await tokenFor("notes:read:self");
  const manager = await tokenFor("sessions:manage:self");
  expect((await change("", FIRST, NEXT, reader)).status).toBe(403);
  expect(await answer(await change("", "not-the-password", NEXT, manager))).toEqual([
    403,
    "forbidden",
    "wrongPassword",
  ]);
  expect((await change(person.cookie, FIRST, NEXT)).status).toBe(204);
  expect((await call("/api/notes", "", "GET", undefined, reader)).status).toBe(200);
});

test("a wrong current password changes nothing and keeps every session", async () => {
  const other = cookieOf(await signIn(person.username, FIRST));
  // Not a 401, which would tell the app that its own session ended.
  expect(await answer(await change(person.cookie, "not-the-password", NEXT))).toEqual([
    403,
    "forbidden",
    "wrongPassword",
  ]);
  expect((await call("/api/session", other)).status).toBe(200);
  expect((await signIn(person.username, FIRST)).status).toBe(204);
});

test("refuses a password it couldn't sign in with, before looking at the current one", async () => {
  for (const next of ["short", "x".repeat(129)])
    expect(await answer(await change(person.cookie, "not-the-password", next))).toEqual([
      400,
      "invalidBody",
      "passwordLength",
    ]);
  for (const [current, next] of [
    [undefined, NEXT],
    [FIRST, undefined],
    [1, NEXT],
  ])
    expect(await answer(await change(person.cookie, current, next))).toEqual([
      400,
      "invalidBody",
      "passwordsType",
    ]);
  const huge = await change(person.cookie, "x".repeat(20 * 1024), NEXT);
  expect([400, 413]).toContain(huge.status);
});

test("a browser left signed in can't be used to guess the password, one by one or all at once", async () => {
  const tries = await Promise.all(
    Array.from({ length: 14 }, (_, i) =>
      change(person.cookie, `guess-number-${i}`, NEXT, { "x-forwarded-for": `10.0.0.${i}` }),
    ),
  );
  const statuses = tries.map((r) => r.status);
  expect(statuses.filter((s) => s === 403)).toHaveLength(10);
  expect(statuses.filter((s) => s === 429)).toHaveLength(4);
  // Even the right one waits, and the wait is said.
  const limited = await change(person.cookie, FIRST, NEXT);
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
  // Another person's attempts are their own.
  const neighbour = await join();
  expect((await change(neighbour.cookie, FIRST, NEXT)).status).toBe(204);
  // Hashing this many passwords is slow on purpose, and slower beside the rest of the suite.
}, 30_000);

test("of two changes at once from the same password, one wins", async () => {
  const other = cookieOf(await signIn(person.username, FIRST));
  const [a, b] = await Promise.all([
    change(person.cookie, FIRST, `${NEXT}-a`),
    change(other, FIRST, `${NEXT}-b`),
  ]);
  const won = [a, b].filter((r) => r.status === 204);
  expect(won).toHaveLength(1);
  const [kept, lost] = a.status === 204 ? ["a", "b"] : ["b", "a"];
  expect((await signIn(person.username, `${NEXT}-${kept}`)).status).toBe(204);
  expect((await signIn(person.username, `${NEXT}-${lost}`)).status).toBe(401);
});

test("a sign-in whose password changes while it is checked opens no session", async () => {
  const store = await testStore();
  const make = <A>(f: (s: Store["Service"]) => Effect.Effect<A, unknown>) =>
    store.run(Effect.flatMap(Store, (s) => Effect.orDie(f(s))));
  const account = await make((s) => s.setupOwner({ username: "someone", passwordHash: "before" }));
  await make((s) => s.changePassword({ userId: account.id, from: "before", to: "after" }));
  const open = (checked: string) =>
    make((s) => s.createSession(`token-${checked}`, "agent", account.id, checked));
  expect([await open("before"), await open("after")]).toEqual([false, true]);
  expect((await make((s) => s.forUser(account.id).sessions)).length).toBe(1);
  await store.dispose();
});

test("deleting the account asks for the password too, of a browser and of an access token", async () => {
  const made = await call("/api/tokens", person.cookie, "POST", {
    name: "script",
    scopes: ["sessions:manage:self"],
  });
  const { token } = (await made.json()) as { token: string };
  const leave = (cookie: string, body: unknown, headers = {}) =>
    call("/api/account?purge=true", cookie, "DELETE", body, headers);
  const wrong = { current_password: "not-the-password" };
  for (const res of [
    await leave(person.cookie, wrong),
    await leave("", wrong, { authorization: `Bearer ${token}` }),
  ])
    expect(await answer(res)).toEqual([403, "forbidden", "wrongPassword"]);
  expect(await answer(await leave(person.cookie, {}))).toEqual([400, "invalidBody", "notText"]);
  expect((await signIn(person.username, FIRST)).status).toBe(204);
  expect((await leave(person.cookie, { current_password: FIRST })).status).toBe(204);
  expect((await signIn(person.username, FIRST)).status).toBe(401);
});

test("wrong guesses count together, whichever step asks for the password", async () => {
  for (let i = 0; i < 5; i++) {
    await change(person.cookie, "not-the-password", NEXT);
    await call("/api/account", person.cookie, "DELETE", { current_password: "nor-this-one" });
  }
  const last = await call("/api/account", person.cookie, "DELETE", { current_password: FIRST });
  expect(last.status).toBe(429);
}, 30_000);

test("refused when signed out, and from another site's page", async () => {
  expect((await change("", FIRST, NEXT)).status).toBe(401);
  const foreign = await change(person.cookie, FIRST, NEXT, { origin: "https://evil.example" });
  expect(foreign.status).toBe(403);
  expect((await signIn(person.username, FIRST)).status).toBe(204);
});
