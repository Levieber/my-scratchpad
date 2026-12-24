// Account self-exit and admin removal: immediate revocation of sessions, OAuth grants, and public
// shares, early deletion of that user's per-user backups (with queue retry on transient S3 errors),
// username reservation during 30-day soft-delete, and immediate purge when `?purge=true`.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";

import {
  memoryBucket,
  ownerSessionCookies,
  TEST_OWNER,
  testServer,
  type TestServer,
} from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { Store } from "@/app/storage/store";
import { drainBackupDeletions, takeBackup } from "@/modules/data/server/backups";
import { LINK_HEADER } from "@/shared/domain/pages";

const TOKEN = "removal-test-token";
const LOOPBACK = "http://127.0.0.1:43210/callback";
const VERIFIER = "v".repeat(64);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

let server: TestServer;
let ownerCookie: string;
const mem = memoryBucket();

beforeAll(async () => {
  server = await testServer({ token: TOKEN, bucket: mem.bucket });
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
) =>
  call(path, {
    ...init,
    headers: { cookie, origin: server.url.origin, ...init.headers },
  });

const inviteAndJoin = async (username: string, roleId = "member") => {
  const invited = await asCookie(ownerCookie, "/api/invites", {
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

const grantFor = async (cookie: string) => {
  const reg = await call("/oauth/register", {
    method: "POST",
    body: { client_name: "App", redirect_uris: [LOOPBACK], token_endpoint_auth_method: "none" },
  });
  const { client_id } = (await reg.json()) as { client_id: string };
  const approval = await asCookie(cookie, "/api/oauth/authorization", {
    method: "POST",
    body: {
      response_type: "code",
      client_id,
      redirect_uri: LOOPBACK,
      code_challenge: CHALLENGE,
      code_challenge_method: "S256",
      state: "s",
      scope: "notes:read:self notes:write:self",
      decision: "allow",
    },
  });
  const back = new URL(((await approval.json()) as { redirect_to: string }).redirect_to);
  const tok = await fetch(new URL("/oauth/token", server.url), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id,
      code: back.searchParams.get("code")!,
      redirect_uri: LOOPBACK,
      code_verifier: VERIFIER,
    }),
  });
  return ((await tok.json()) as { access_token: string }).access_token;
};

const backupUsers = () =>
  server.run(Effect.flatMap(Store, (store) => takeBackup(store, mem.bucket)));

describe("user exit and admin removal", () => {
  test("blocks removing the last active admin via self-exit or admin endpoint", async () => {
    const ownerList = (await (await asCookie(ownerCookie, "/api/users")).json()) as {
      id: string;
    }[];
    const ownerId = ownerList[0]!.id;

    const selfExit = await asCookie(ownerCookie, "/api/account", {
      method: "DELETE",
      body: { current_password: TEST_OWNER.password },
    });
    expect([selfExit.status, (await selfExit.json()).error]).toEqual([409, "lastAdmin"]);

    const adminDelete = await asCookie(ownerCookie, `/api/users/${ownerId}`, {
      method: "DELETE",
    });
    expect([adminDelete.status, (await adminDelete.json()).error]).toEqual([403, "forbidden"]);
  });

  test("self-exit revokes session/OAuth/share immediately, deletes only that user's backups, and reserves username", async () => {
    const alice = await inviteAndJoin("alice_exit");
    const bob = await inviteAndJoin("bob_stay");
    const aliceAccess = await grantFor(alice.cookie);

    const noteRes = await asCookie(alice.cookie, "/api/notes", {
      method: "POST",
      body: { body: "Alice secret note" },
    });
    const aliceNote = (await noteRes.json()) as { id: string };
    const shareRes = await asCookie(alice.cookie, `/api/notes/${aliceNote.id}/share`, {
      method: "POST",
      body: {},
    });
    const {
      share: { token: shareToken },
    } = (await shareRes.json()) as { share: { token: string } };
    expect(
      (await call("/api/shared/note", { headers: { [LINK_HEADER]: shareToken } })).status,
    ).toBe(200);

    await backupUsers();
    const keysBefore = [...mem.objects.keys()];
    expect(keysBefore.some((k) => k.startsWith(`backups/pad-${alice.userId}-`))).toBe(true);
    expect(keysBefore.some((k) => k.startsWith(`backups/pad-${bob.userId}-`))).toBe(true);

    // An OAuth grant cannot delete the user's account.
    const fromOAuth = await call("/api/account", {
      method: "DELETE",
      headers: { authorization: `Bearer ${aliceAccess}` },
    });
    expect(fromOAuth.status).toBe(403);

    const exited = await asCookie(alice.cookie, "/api/account", {
      method: "DELETE",
      body: { current_password: "correct-horse-battery" },
    });
    expect(exited.status).toBe(204);

    // Session, OAuth token, sign-in, and public share are all gone right away.
    expect((await asCookie(alice.cookie, "/api/notes")).status).toBe(401);
    expect(
      (await call("/api/notes", { headers: { authorization: `Bearer ${aliceAccess}` } })).status,
    ).toBe(401);
    expect(
      (await call("/api/shared/note", { headers: { [LINK_HEADER]: shareToken } })).status,
    ).toBe(404);
    expect(
      (
        await call("/api/session", {
          method: "POST",
          body: { username: "alice_exit", password: "correct-horse-battery" },
        })
      ).status,
    ).toBe(401);

    // Alice's backups are gone; Bob's remain untouched.
    const keysAfter = [...mem.objects.keys()];
    expect(keysAfter.some((k) => k.startsWith(`backups/pad-${alice.userId}-`))).toBe(false);
    expect(keysAfter.some((k) => k.startsWith(`backups/pad-${bob.userId}-`))).toBe(true);

    // Username stays reserved while soft-deleted.
    const dupInvite = await asCookie(ownerCookie, "/api/invites", {
      method: "POST",
      body: { role_id: "member" },
    });
    const { token: dupToken } = (await dupInvite.json()) as { token: string };
    const collision = await call("/api/invites/accept", {
      method: "POST",
      headers: { [LINK_HEADER]: dupToken },
      body: { username: "alice_exit", password: "another-long-password" },
    });
    expect(collision.status).toBe(409);

    // Active users list excludes Alice.
    const users = (await (await asCookie(ownerCookie, "/api/users")).json()) as { id: string }[];
    expect(users.some((u) => u.id === alice.userId)).toBe(false);
    expect(users.some((u) => u.id === bob.userId)).toBe(true);
  }, 30_000);

  test("admin removal with purge=true erases DB rows immediately and releases username", async () => {
    const carol = await inviteAndJoin("carol_purge");
    await asCookie(carol.cookie, "/api/notes", {
      method: "POST",
      body: { body: "Carol note to purge" },
    });
    await backupUsers();

    // Simulate transient S3 failure: account removal still commits and queues backup deletion.
    mem.state.down = true;
    const removed = await asCookie(ownerCookie, `/api/users/${carol.userId}?purge=true`, {
      method: "DELETE",
    });
    expect(removed.status).toBe(204);
    mem.state.down = false;

    const leftover = await server.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const users = yield* sql`SELECT id FROM users WHERE id = ${carol.userId}`;
        const notes = yield* sql`SELECT id FROM notes WHERE owner_id = ${carol.userId}`;
        const queued =
          yield* sql`SELECT user_id FROM backup_deletions WHERE user_id = ${carol.userId}`;
        return { users: users.length, notes: notes.length, queued: queued.length };
      }),
    );
    expect(leftover).toEqual({ users: 0, notes: 0, queued: 1 });

    // Next backup loop drain deletes Carol's backups and clears the queue.
    const drained = await server.run(
      Effect.flatMap(Store, (store) => drainBackupDeletions(store, mem.bucket)),
    );
    expect(drained).toBeGreaterThan(0);
    expect([...mem.objects.keys()].some((k) => k.startsWith(`backups/pad-${carol.userId}-`))).toBe(
      false,
    );

    // Username is immediately reusable after hard purge.
    const freshInvite = await asCookie(ownerCookie, "/api/invites", {
      method: "POST",
      body: { role_id: "member" },
    });
    const { token } = (await freshInvite.json()) as { token: string };
    const reused = await call("/api/invites/accept", {
      method: "POST",
      headers: { [LINK_HEADER]: token },
      body: { username: "carol_purge", password: "new-long-password-123" },
    });
    expect(reused.status).toBe(201);
  });

  test("purgeExpiredUsers clears only soft-deleted users past the 30-day window", async () => {
    const dave = await inviteAndJoin("dave_expired");
    await asCookie(ownerCookie, `/api/users/${dave.userId}`, { method: "DELETE" });

    // Future cutoff purges Dave; past cutoff leaves him intact.
    const none = await server.run(
      Effect.flatMap(Store, (store) => store.purgeExpiredUsers("2000-01-01T00:00:00.000Z")),
    );
    expect(none).toBe(0);

    const purged = await server.run(
      Effect.flatMap(Store, (store) => store.purgeExpiredUsers("2999-01-01T00:00:00.000Z")),
    );
    expect(purged).toBeGreaterThanOrEqual(1);
    const exists = await server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`SELECT id FROM users WHERE id = ${dave.userId}`,
      ),
    );
    expect(exists.length).toBe(0);
  });
});
