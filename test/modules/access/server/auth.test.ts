// First-run owner setup, username/password sign-in, rate limiting, single-use invites, rank
// checks, and role-scoped session enforcement.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";

import { ROOT, spawnEnv, testServer, testStore, type TestServer } from "@test/support";
import * as Effect from "effect/Effect";

import { Store } from "@/app/storage/store";
import type { CreatedInvite } from "@/modules/access/domain/schemas";
import { INVITE_DAYS } from "@/modules/access/domain/users";
import { clientKey, normalizeClientIp } from "@/modules/access/server/auth";
import { ADMIN_ROLE_ID, MEMBER_ROLE_ID } from "@/modules/access/storage/users";
import { LINK_HEADER } from "@/shared/domain/pages";

const TOKEN = "server-secret-for-auth-tests";
const SETUP_TOKEN = "one-time-setup-token";
const OWNER_CREDS = { username: "owner", password: "owner-long-password", name: "Owner" };
const ALICE_CREDS = { username: "alice", password: "alice-long-password", name: "Alice" };

let server: TestServer;

beforeAll(async () => {
  server = await testServer({ token: TOKEN, setupToken: SETUP_TOKEN });
});
afterAll(() => server.stop());

test("a password's hash costs what protects people, whatever the tests ask for", () => {
  // Out of this process, where test/preload.ts makes it cheap. OWASP asks for 19 MiB and 2 passes.
  const { stdout } = spawnSync(
    "bun",
    ["-e", 'console.log(await require("@/modules/access/server/auth").hashPassword("x"))'],
    { cwd: ROOT, env: spawnEnv() },
  );
  const [, memory, passes] =
    /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=1\$/.exec(stdout.toString()) ?? [];
  expect(Number(memory)).toBeGreaterThanOrEqual(64 * 1024);
  expect(Number(passes)).toBeGreaterThanOrEqual(2);
});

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

const cookieFrom = (res: Response) => res.headers.getSetCookie()[0]!.split(";")[0]!;

const as = (
  cookie: string,
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) => call(path, { ...init, headers: { cookie, origin: server.url.origin, ...init.headers } });

const err = async (res: Response) => [res.status, (await res.json()).error];

describe("first-run setup and username/password sign-in", () => {
  test("reports needs_setup until owner claims the instance with the setup token", async () => {
    const before = await (await call("/api/auth/status")).json();
    expect(before).toEqual({ needs_setup: true });

    expect(
      await err(
        await call("/api/auth/setup", {
          method: "POST",
          body: { setup_token: "wrong-token", ...OWNER_CREDS },
        }),
      ),
    ).toEqual([401, "unauthorized"]);

    const claimed = await call("/api/auth/setup", {
      method: "POST",
      body: { setup_token: SETUP_TOKEN, ...OWNER_CREDS },
    });
    expect(claimed.status).toBe(201);
    const ownerCookie = cookieFrom(claimed);
    const body = await claimed.json();
    expect(body).toMatchObject({ username: "owner", role_id: ADMIN_ROLE_ID });
    expect(body.password_hash).toBeUndefined();

    expect(await (await call("/api/auth/status")).json()).toEqual({ needs_setup: false });
    expect(
      await err(
        await call("/api/auth/setup", {
          method: "POST",
          body: { setup_token: SETUP_TOKEN, username: "attacker", password: "long-password-123" },
        }),
      ),
    ).toEqual([409, "setupClosed"]);

    const me = await (await as(ownerCookie, "/api/session")).json();
    expect(me.user.username).toBe("owner");
    expect(me.user.scopes).toContain("users:read:all");
    expect(me.user.scopes).toContain("invites:manage:all");
  });

  test("does not fail open when no setupToken is configured", async () => {
    const unconfigured = await testServer({ token: TOKEN });
    const res = await fetch(new URL("/api/auth/setup", unconfigured.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ setup_token: "", ...OWNER_CREDS }),
    });
    expect(res.status).toBe(401);
    await unconfigured.stop();
  });

  test("signs in case-insensitively and rejects bad credentials or legacy token login", async () => {
    const ok = await call("/api/session", {
      method: "POST",
      body: { username: "  OWNER ", password: OWNER_CREDS.password },
    });
    expect(ok.status).toBe(204);

    expect(
      await err(
        await call("/api/session", {
          method: "POST",
          body: { username: "owner", password: "wrong-password" },
        }),
      ),
    ).toEqual([401, "unauthorized"]);

    expect(
      await err(
        await call("/api/session", {
          method: "POST",
          body: { username: "nobody", password: "wrong-password" },
        }),
      ),
    ).toEqual([401, "unauthorized"]);

    expect(
      await err(await call("/api/session", { method: "POST", body: { token: TOKEN } })),
    ).toEqual([400, "invalidBody"]);
  });

  test("rate-limits repeated sign-in attempts per username and persists across restarts", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = mkdtempSync(join(tmpdir(), "pad-rate-limit-"));
    const db = join(dir, "pad.db");
    try {
      const before = await testServer({ token: TOKEN, setupToken: SETUP_TOKEN, db });
      await fetch(new URL("/api/auth/setup", before.url), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ setup_token: SETUP_TOKEN, ...OWNER_CREDS }),
      });
      // At once, not in turn: each checks a password, which is slow on purpose, and ten in a row
      // outlast the test's time limit on a busy machine.
      const refused = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          fetch(new URL("/api/session", before.url), {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-forwarded-for": `198.51.100.${i}`,
            },
            body: JSON.stringify({ username: "owner", password: "wrong-password" }),
          }),
        ),
      );
      expect(refused.map((res) => res.status)).toEqual(Array(10).fill(401));
      await before.stop();

      const after = await testServer({ token: TOKEN, setupToken: SETUP_TOKEN, db });
      const blocked = await fetch(new URL("/api/session", after.url), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.1",
        },
        body: JSON.stringify({ username: "owner", password: "wrong-password" }),
      });
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
      await after.stop();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the sign-in limit", () => {
  const FIFTEEN_MINUTES = 15 * 60 * 1000;
  let own: TestServer;
  beforeAll(async () => {
    own = await testServer({ token: TOKEN, setupToken: SETUP_TOKEN });
  });
  afterAll(() => own.stop());

  /** How many of `count` wrong sign-ins sent at once got each status. */
  const guess = async (
    count: number,
    username: (i: number) => string,
    ip: (i: number) => string,
  ) => {
    const statuses = await Promise.all(
      Array.from({ length: count }, async (_, i) => {
        const res = await fetch(new URL("/api/session", own.url), {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": ip(i) },
          body: JSON.stringify({ username: username(i), password: "wrong-password" }),
        });
        return res.status;
      }),
    );
    const of = (status: number) => statuses.filter((s) => s === status).length;
    return { checked: of(401), refused: of(429) };
  };

  test("holds for one username when the attempts arrive together, from many addresses", async () => {
    expect(
      await guess(
        14,
        () => "somebody",
        (i) => `198.51.100.${i}`,
      ),
    ).toEqual({ checked: 10, refused: 4 });
  });

  test("holds for one address when the attempts arrive together, for many usernames", async () => {
    expect(
      await guess(
        24,
        (i) => `person-${i}`,
        () => "203.0.113.7",
      ),
    ).toEqual({ checked: 20, refused: 4 });
  });

  test("a refused attempt counts against none of its limits, and the window ends", async () => {
    const { run, advance, dispose } = await testStore();
    const hit = (...limits: { key: string; max: number }[]) =>
      run(Effect.flatMap(Store, (store) => store.rateLimitHit(limits, FIFTEEN_MINUTES)));
    const address = { key: "address", max: 2 };
    const username = { key: "username", max: 1 };
    expect(await hit(address, username)).toBeUndefined();
    expect(await hit(address, username)).toBe(FIFTEEN_MINUTES / 1000);
    expect(await hit(address)).toBeUndefined();
    expect(await hit(address)).toBe(FIFTEEN_MINUTES / 1000);
    await advance(FIFTEEN_MINUTES);
    expect(await hit(address, username)).toBeUndefined();
    await dispose();
  });

  test("an attempt given back leaves room for the next, and never more than the limit", async () => {
    const { run, dispose } = await testStore();
    const hit = run.bind(
      null,
      Effect.flatMap(Store, (store) =>
        store.rateLimitHit([{ key: "address", max: 1 }], FIFTEEN_MINUTES),
      ),
    );
    const refund = run.bind(
      null,
      Effect.flatMap(Store, (store) => store.rateLimitRefund("address")),
    );
    for (let signIn = 0; signIn < 5; signIn++) {
      expect(await hit()).toBeUndefined();
      await refund();
    }
    await refund();
    expect(await hit()).toBeUndefined();
    expect(await hit()).toBeGreaterThan(0);
    await dispose();
  });

  test("signing in doesn't use up the address others share", async () => {
    const creds = { username: "owner", password: OWNER_CREDS.password };
    const post = (path: string, body: unknown) =>
      fetch(new URL(path, own.url), {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.50" },
        body: JSON.stringify(body),
      });
    expect((await post("/api/auth/setup", { setup_token: SETUP_TOKEN, ...creds })).status).toBe(
      201,
    );
    // Three groups, so no more than the username's ten are ever in flight.
    for (let group = 0; group < 3; group++) {
      const signedIn = await Promise.all(
        Array.from({ length: 8 }, () => post("/api/session", creds)),
      );
      expect(signedIn.map((res) => res.status)).toEqual(Array(8).fill(204));
    }
    // Hashing this many passwords is slow on purpose, and slower beside the rest of the suite.
  }, 30_000);
});

describe("invites, rank checks, and role-scoped sessions", () => {
  const loginOwner = async () =>
    cookieFrom(
      await call("/api/session", {
        method: "POST",
        body: { username: OWNER_CREDS.username, password: OWNER_CREDS.password },
      }),
    );

  test("admin cannot invite to an equal or higher role", async () => {
    const ownerCookie = await loginOwner();
    const res = await as(ownerCookie, "/api/invites", {
      method: "POST",
      body: { role_id: ADMIN_ROLE_ID },
    });
    expect(await err(res)).toEqual([403, "forbidden"]);
  });

  test("invite lifecycle: preview, atomic single-use accept, list without secrets, and member scope isolation", async () => {
    const ownerCookie = await loginOwner();
    const createdRes = await as(ownerCookie, "/api/invites", {
      method: "POST",
      body: { role_id: MEMBER_ROLE_ID },
    });
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as CreatedInvite;
    expect(created.url).toEndWith(`/invite#${created.token}`);
    expect(created.role_id).toBe(MEMBER_ROLE_ID);

    const listed = await (await as(ownerCookie, "/api/invites")).json();
    expect(JSON.stringify(listed)).not.toContain(created.token);

    const preview = await (
      await call("/api/invites/preview", { headers: { [LINK_HEADER]: created.token } })
    ).json();
    expect(preview).toMatchObject({ role_name: "Member", status: "valid" });

    // Concurrent accepts: exactly one wins, the other gets 410 inviteExpired.
    const [first, second] = await Promise.all([
      call("/api/invites/accept", {
        method: "POST",
        headers: { [LINK_HEADER]: created.token },
        body: ALICE_CREDS,
      }),
      call("/api/invites/accept", {
        method: "POST",
        headers: { [LINK_HEADER]: created.token },
        body: { username: "bob", password: "bob-long-password" },
      }),
    ]);
    const statuses = [first.status, second.status].toSorted((a, b) => a - b);
    expect(statuses).toEqual([201, 410]);

    const accepted = first.status === 201 ? first : second;
    const aliceCookie = cookieFrom(accepted);

    // Member session resolves role.scopes instead of "all": personal routes work, admin routes 403.
    expect((await as(aliceCookie, "/api/notes")).status).toBe(200);
    expect((await as(aliceCookie, "/api/backups")).status).toBe(200);
    expect(await err(await as(aliceCookie, "/api/backups", { method: "POST" }))).toEqual([
      403,
      "forbidden",
    ]);
    expect(await err(await as(aliceCookie, "/api/users"))).toEqual([403, "forbidden"]);
    expect(await err(await as(aliceCookie, "/api/invites"))).toEqual([403, "forbidden"]);

    // Directory lists both users without password hashes.
    const users = await (await as(ownerCookie, "/api/users")).json();
    expect(users.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(users)).not.toContain("password_hash");
    expect(JSON.stringify(users)).not.toContain(ALICE_CREDS.password);
  });

  test("an invite is previewed and accepted with its secret in a header", async () => {
    const ownerCookie = await loginOwner();
    const invited = await as(ownerCookie, "/api/invites", {
      method: "POST",
      body: { role_id: MEMBER_ROLE_ID },
    });
    const { token } = (await invited.json()) as CreatedInvite;
    const headers = { [LINK_HEADER]: token };
    expect(await (await call("/api/invites/preview", { headers })).json()).toMatchObject({
      role_name: "Member",
      status: "valid",
    });
    expect(await err(await call("/api/invites/preview"))).toEqual([404, "inviteNotFound"]);

    const accept = (more: Record<string, string>) =>
      call("/api/invites/accept", {
        method: "POST",
        body: { username: "dora", password: "dora-long-password" },
        headers: more,
      });
    expect(await err(await accept({}))).toEqual([404, "inviteNotFound"]);
    expect(await err(await accept({ ...headers, "sec-fetch-site": "cross-site" }))).toEqual([
      403,
      "forbidden",
    ]);
    const joined = await accept(headers);
    expect(joined.status).toBe(201);
    expect((await as(cookieFrom(joined), "/api/notes")).status).toBe(200);
    expect(await err(await accept(headers))).toEqual([410, "inviteExpired"]);
  });

  test("revoked and expired invites cannot be accepted", async () => {
    const ownerCookie = await loginOwner();
    const one = (await (
      await as(ownerCookie, "/api/invites", {
        method: "POST",
        body: { role_id: MEMBER_ROLE_ID },
      })
    ).json()) as CreatedInvite;
    expect((await as(ownerCookie, `/api/invites/${one.id}`, { method: "DELETE" })).status).toBe(
      204,
    );
    expect(
      await err(await call("/api/invites/preview", { headers: { [LINK_HEADER]: one.token } })),
    ).toEqual([404, "inviteNotFound"]);

    const expiredAt = new Date(Date.now() - (INVITE_DAYS + 1) * 86_400_000).toISOString();
    const raw = "expired-raw-token";
    const { hashOpaqueToken } = await import("@/modules/access/server/auth");
    await server.run(
      Effect.flatMap(Store, (s) =>
        s.createInvite({
          token_hash: hashOpaqueToken(raw),
          role_id: MEMBER_ROLE_ID,
          created_by: "owner",
          expires_at: expiredAt,
        }),
      ),
    );
    const preview = await (
      await call("/api/invites/preview", { headers: { [LINK_HEADER]: raw } })
    ).json();
    expect(preview.status).toBe("expired");
    expect(
      await err(
        await call("/api/invites/accept", {
          method: "POST",
          headers: { [LINK_HEADER]: raw },
          body: { username: "charlie", password: "charlie-long-password" },
        }),
      ),
    ).toEqual([410, "inviteExpired"]);
  });

  test("non-admin role with invites:manage:all still cannot create or revoke higher-ranked invites", async () => {
    const ownerCookie = await loginOwner();
    const { hashPassword } = await import("@/modules/access/server/auth");
    const { SqlClient } = await import("effect/sql/SqlClient");
    const modHash = await hashPassword("mod-long-password");
    const modRole = await server.run(
      Effect.gen(function* () {
        const s = yield* Store;
        const sql = yield* SqlClient;
        const role = yield* s.createRole({
          name: "Moderator",
          position: 50,
          scopes: ["notes:read:self", "invites:manage:all"],
        });
        const modUser = yield* s.createUser("Mod", role.id);
        yield* sql`UPDATE users SET username = 'moderator', password_hash = ${modHash} WHERE id = ${modUser.id}`;
        return role;
      }),
    );

    const modCookie = cookieFrom(
      await call("/api/session", {
        method: "POST",
        body: { username: "moderator", password: "mod-long-password" },
      }),
    );

    // Moderator (pos 50) can invite Member (pos 10) but not Moderator (pos 50) or Admin (pos 100).
    expect(
      (await as(modCookie, "/api/invites", { method: "POST", body: { role_id: MEMBER_ROLE_ID } }))
        .status,
    ).toBe(201);
    expect(
      await err(
        await as(modCookie, "/api/invites", { method: "POST", body: { role_id: modRole.id } }),
      ),
    ).toEqual([403, "forbidden"]);
    expect(
      await err(
        await as(modCookie, "/api/invites", { method: "POST", body: { role_id: ADMIN_ROLE_ID } }),
      ),
    ).toEqual([403, "forbidden"]);

    // Owner (pos 100) creates a Moderator invite; Moderator (pos 50) cannot revoke it.
    const modInvite = (await (
      await as(ownerCookie, "/api/invites", { method: "POST", body: { role_id: modRole.id } })
    ).json()) as CreatedInvite;
    expect(
      await err(await as(modCookie, `/api/invites/${modInvite.id}`, { method: "DELETE" })),
    ).toEqual([403, "forbidden"]);
  });

  test("returns structured rule names for auth validation errors", async () => {
    const adminLogin = await call("/api/session", {
      method: "POST",
      body: { username: OWNER_CREDS.username, password: OWNER_CREDS.password },
    });
    const ownerCookie = cookieFrom(adminLogin);
    const invite = (await (
      await as(ownerCookie, "/api/invites", { method: "POST", body: { role_id: MEMBER_ROLE_ID } })
    ).json()) as CreatedInvite;

    const badUser = (await (
      await call("/api/invites/accept", {
        method: "POST",
        headers: { [LINK_HEADER]: invite.token },
        body: { username: "a", password: "valid-long-password" },
      })
    ).json()) as { error: string; rule?: string };
    expect([badUser.error, badUser.rule]).toEqual(["invalidBody", "usernameFormat"]);

    const badPass = (await (
      await call("/api/invites/accept", {
        method: "POST",
        headers: { [LINK_HEADER]: invite.token },
        body: { username: "charlie", password: "short" },
      })
    ).json()) as { error: string; rule?: string };
    expect([badPass.error, badPass.rule]).toEqual(["invalidBody", "passwordLength"]);

    const missing = (await (
      await call("/api/session", { method: "POST", body: { username: "   ", password: "" } })
    ).json()) as { error: string; rule?: string };
    expect([missing.error, missing.rule]).toEqual(["invalidBody", "credentialsRequired"]);

    const wrongType = (await (
      await call("/api/session", { method: "POST", body: { username: 123 } })
    ).json()) as { error: string; rule?: string };
    expect([wrongType.error, wrongType.rule]).toEqual(["invalidBody", "credentialsType"]);
  });
});

describe("clientKey proxy and IP normalization", () => {
  const req = (headers: Record<string, string>) =>
    ({ headers }) as unknown as Parameters<typeof clientKey>[0];

  test("ignores spoofed CF-Connecting-IP when PAD_TRUST_CF_PROXY is off", () => {
    const headers = { "cf-connecting-ip": "198.51.100.99", "x-forwarded-for": "203.0.113.10" };
    expect(clientKey(req(headers), false)).toBe("203.0.113.10");
    expect(clientKey(req(headers), true)).toBe("198.51.100.99");
  });

  test("reads the right-most X-Forwarded-For hop so spoofed left-most values cannot evade limits", () => {
    const a = req({ "x-forwarded-for": "1.1.1.1, 203.0.113.42" });
    const b = req({ "x-forwarded-for": "9.9.9.9, 8.8.8.8, 203.0.113.42" });
    expect(clientKey(a, false)).toBe("203.0.113.42");
    expect(clientKey(b, false)).toBe("203.0.113.42");
  });

  test("masks IPv6 addresses to /64 and unwraps IPv4-mapped IPv6", () => {
    expect(normalizeClientIp("2001:0db8:0001:0002:abcd:ef01:2345:6789")).toBe("2001:db8:1:2::/64");
    expect(normalizeClientIp("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(normalizeClientIp("2001:db8:1:3::1")).toBe("2001:db8:1:3::/64");
    expect(normalizeClientIp("[2001:db8:1:2::dead:beef]")).toBe("2001:db8:1:2::/64");
    expect(normalizeClientIp("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(clientKey(req({ "cf-connecting-ip": "2001:db8:1:2::1234" }), true)).toBe(
      "2001:db8:1:2::/64",
    );
  });
});
