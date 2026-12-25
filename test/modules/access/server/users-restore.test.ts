// Restoring a removed account: what comes back and what stays gone, who may do it and until when,
// and that no other account changes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { memoryBucket, ownerSessionCookies, testServer, type TestServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { Store } from "@/app/storage/store";
import { hashPassword } from "@/modules/access/server/auth";
import { drainBackupDeletions, takeBackup } from "@/modules/data/server/backups";
import { LINK_HEADER } from "@/shared/domain/pages";

const PASSWORD = "correct-horse-battery";
const DAY = 24 * 60 * 60 * 1000;

let server: TestServer;
let owner: string;
const mem = memoryBucket();

const cookieOf = (res: Response) => res.headers.getSetCookie()[0]!.split(";")[0]!;

beforeAll(async () => {
  server = await testServer({ token: "restore-test-token", bucket: mem.bucket });
  owner = cookieOf(await ownerSessionCookies(server));
});
afterAll(() => server.stop());

type Init = { method?: string; body?: unknown; headers?: Record<string, string> };

const call = (path: string, { method = "GET", body, headers = {} }: Init = {}) =>
  fetch(new URL(path, server.url), {
    method,
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

const as = (cookie: string, path: string, init: Init = {}) =>
  call(path, { ...init, headers: { cookie, origin: server.url.origin, ...init.headers } });

const read = async <T>(cookie: string, path: string) =>
  (await (await as(cookie, path)).json()) as T;

const signIn = (username: string) =>
  call("/api/session", { method: "POST", body: { username, password: PASSWORD } });

const join = async (username: string) => {
  const invited = await as(owner, "/api/invites", { method: "POST", body: { role_id: "member" } });
  const { token } = (await invited.json()) as { token: string };
  const joined = await call("/api/invites/accept", {
    method: "POST",
    headers: { [LINK_HEADER]: token },
    body: { username, password: PASSWORD, name: username },
  });
  expect(joined.status).toBe(201);
  const { id } = (await joined.json()) as { id: string };
  return { cookie: cookieOf(joined), id };
};

const remove = async (id: string, query = "") =>
  expect((await as(owner, `/api/users/${id}${query}`, { method: "DELETE" })).status).toBe(204);

const restore = (cookie: string, id: string) =>
  as(cookie, `/api/users/${id}/restore`, { method: "POST" });

const refusal = async (res: Response) => [res.status, (await res.json()).error];

type Removed = { id: string; name: string; deleted_at: string; erased_at: string };
const removed = () => read<Removed[]>(owner, "/api/users/removed");

const removedAgo = (id: string, ms: number) =>
  server.run(
    Effect.flatMap(
      SqlClient.SqlClient,
      (sql) =>
        sql`UPDATE users SET deleted_at = ${new Date(Date.now() - ms).toISOString()} WHERE id = ${id}`,
    ),
  );

/**
 * Everything an account's own export has: notes with history, views, pins, trash and activity.
 * When something was deleted is left out: restoring moves it (its own test).
 */
const archive = async (cookie: string) => {
  const { exported_at: _, ...rest } = await read<Record<string, unknown>>(
    cookie,
    "/api/export?deleted=true",
  );
  return JSON.parse(JSON.stringify(rest), (key, value) =>
    key === "deleted_at" ? "deleted" : value,
  );
};

/** An account with something of each kind it can lose. */
const furnished = async (username: string) => {
  const account = await join(username);
  const make = async (body: string) =>
    (await (await as(account.cookie, "/api/notes", { method: "POST", body: { body } })).json()) as {
      id: string;
    };
  const kept = await make(`${username} keeps this`);
  const trashed = await make(`${username} threw this away`);
  await as(account.cookie, `/api/notes/${kept.id}`, {
    method: "PUT",
    body: { body: `${username} rewrote this` },
  });
  await as(account.cookie, `/api/notes/${trashed.id}`, { method: "DELETE" });
  const steps = [
    await as(account.cookie, `/api/pins/${kept.id}`, { method: "PUT" }),
    await as(account.cookie, "/api/views", {
      method: "POST",
      body: { name: `${username} view`, query: "keeps" },
    }),
  ];
  expect(steps.map((r) => r.ok)).toEqual([true, true]);
  return { ...account, note: kept.id };
};

describe("restoring a removed account", () => {
  test("brings back all of its data and its password, and changes no other account", async () => {
    const alice = await furnished("alice");
    const bob = await furnished("bob");
    const before = await archive(alice.cookie);
    const others = [await archive(bob.cookie), await archive(owner)];

    await remove(alice.id);
    expect((await signIn("alice")).status).toBe(401);
    expect((await restore(owner, alice.id)).status).toBe(204);

    const back = await signIn("alice");
    expect(back.status).toBe(204);
    expect(await archive(cookieOf(back))).toEqual(before);
    expect([await archive(bob.cookie), await archive(owner)]).toEqual(others);
    expect((await removed()).map((u) => u.id)).not.toContain(alice.id);
    const members = await read<{ id: string }[]>(owner, "/api/users");
    expect(members.map((u) => u.id)).toContain(alice.id);
  }, 30_000);

  test("leaves ended what the removal ended: sessions, access tokens and share links", async () => {
    const carol = await furnished("carol");
    const shared = await as(carol.cookie, `/api/notes/${carol.note}/share`, {
      method: "POST",
      body: {},
    });
    const link = ((await shared.json()) as { share: { token: string } }).share.token;
    const made = await as(carol.cookie, "/api/tokens", {
      method: "POST",
      body: { name: "script", scopes: ["notes:read:self"] },
    });
    const { token } = (await made.json()) as { token: string };
    const bearer = { headers: { authorization: `Bearer ${token}` } };
    expect((await call("/api/notes", bearer)).status).toBe(200);

    await remove(carol.id);
    expect((await restore(owner, carol.id)).status).toBe(204);

    expect((await as(carol.cookie, "/api/notes")).status).toBe(401);
    expect((await call("/api/notes", bearer)).status).toBe(401);
    expect((await call("/api/shared/note", { headers: { [LINK_HEADER]: link } })).status).toBe(404);
  });

  test("the trash comes back with the days it had left, for this account alone", async () => {
    const [jill, kate] = [await furnished("jill"), await furnished("kate")];
    const view = await as(jill.cookie, "/api/views", {
      method: "POST",
      body: { name: "gone", query: "x" },
    });
    const { id: viewId } = (await view.json()) as { id: string };
    await as(jill.cookie, `/api/views/${viewId}`, { method: "DELETE" });
    // Deleted 20 days before the account was removed, which was 25 days ago: past 30 in all.
    const deleted = new Date(Date.now() - 45 * DAY).toISOString();
    await server.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        for (const table of ["notes", "views"])
          yield* sql`UPDATE ${sql(table)} SET deleted_at = ${deleted}
            WHERE owner_id = ${jill.id} AND deleted_at IS NOT NULL`;
      }),
    );
    type Trash = Record<"notes" | "views", { deleted_at: string }[]>;
    const others = await read<Trash>(kate.cookie, "/api/trash");
    await remove(jill.id);
    await removedAgo(jill.id, 25 * DAY);
    expect((await restore(owner, jill.id)).status).toBe(204);

    await server.run(Effect.flatMap(Store, (store) => store.forUser(jill.id).purgeExpired));
    const back = await read<Trash>(cookieOf(await signIn("jill")), "/api/trash");
    const ages = [...back.notes, ...back.views].map((item) =>
      Math.round((Date.now() - Date.parse(item.deleted_at)) / DAY),
    );
    expect(ages).toEqual([20, 20]);
    expect(await read<Trash>(kate.cookie, "/api/trash")).toEqual(others);
  });

  test("backs the account up again, and a deletion still queued doesn't take the new backups", async () => {
    const dave = await join("dave");
    const ofDave = () => [...mem.objects.keys()].filter((k) => k.includes(`pad-${dave.id}-`));
    mem.state.down = true;
    await remove(dave.id);
    mem.state.down = false;
    expect((await restore(owner, dave.id)).status).toBe(204);

    await server.run(Effect.flatMap(Store, (store) => takeBackup(store, mem.bucket)));
    expect(ofDave()).toHaveLength(1);
    await server.run(Effect.flatMap(Store, (store) => drainBackupDeletions(store, mem.bucket)));
    expect(ofDave()).toHaveLength(1);
  });

  test("lists each removed account with when it is erased, and never its password", async () => {
    const erin = await join("erin");
    await remove(erin.id);
    const res = await as(owner, "/api/users/removed");
    expect(res.headers.get("cache-control")).toContain("no-store");
    const listed = ((await res.json()) as Removed[]).find((u) => u.id === erin.id)!;
    expect(Date.parse(listed.erased_at) - Date.parse(listed.deleted_at)).toBe(30 * DAY);
    expect(JSON.stringify(listed)).not.toContain("password");
  });

  test("ends with the 30 days, even before the hourly sweep has erased the account", async () => {
    const frank = await join("frank");
    await remove(frank.id);
    await removedAgo(frank.id, 30 * DAY + 1000);
    expect((await removed()).map((u) => u.id)).not.toContain(frank.id);
    expect(await refusal(await restore(owner, frank.id))).toEqual([404, "userNotFound"]);

    await removedAgo(frank.id, 30 * DAY - 60_000);
    expect((await removed()).map((u) => u.id)).toContain(frank.id);
    expect((await restore(owner, frank.id)).status).toBe(204);
  });

  test("refuses an account that is active, erased or unknown", async () => {
    const grace = await join("grace");
    expect(await refusal(await restore(owner, grace.id))).toEqual([404, "userNotFound"]);
    await remove(grace.id, "?purge=true");
    expect(await refusal(await restore(owner, grace.id))).toEqual([404, "userNotFound"]);
    expect(await refusal(await restore(owner, "nobody"))).toEqual([404, "userNotFound"]);
  });

  test("only for someone with a higher role and the scope to remove accounts", async () => {
    const henry = await join("henry");
    const member = await join("iris");
    const hash = await hashPassword(PASSWORD);
    const peer = await server.run(
      Effect.gen(function* () {
        const store = yield* Store;
        const sql = yield* SqlClient.SqlClient;
        const role = yield* store.createRole({
          name: "Moderator",
          position: 50,
          scopes: ["users:remove:all"],
        });
        const named = Effect.fnUntraced(function* (username: string, roleId: string) {
          const { id } = yield* store.createUser(username, roleId);
          yield* sql`UPDATE users SET username = ${username}, password_hash = ${hash} WHERE id = ${id}`;
          return id;
        });
        yield* named("moderator", role.id);
        const equal = yield* named("moderator-2", role.id);
        const admin = yield* named("admin-2", "admin");
        yield* store.removeUser(equal);
        yield* store.removeUser(admin);
        return { equal, admin };
      }),
    );
    await remove(henry.id);
    const moderator = cookieOf(await signIn("moderator"));

    expect((await as(member.cookie, "/api/users/removed")).status).toBe(403);
    expect(await refusal(await restore(member.cookie, henry.id))).toEqual([403, "forbidden"]);
    expect((await call(`/api/users/${henry.id}/restore`, { method: "POST" })).status).toBe(401);
    const elsewhere = { cookie: owner, origin: "https://elsewhere.example" };
    expect(
      (await call(`/api/users/${henry.id}/restore`, { method: "POST", headers: elsewhere })).status,
    ).toBe(403);
    expect(await refusal(await restore(moderator, peer.equal))).toEqual([403, "forbidden"]);
    expect(await refusal(await restore(moderator, peer.admin))).toEqual([403, "forbidden"]);
    expect(await refusal(await restore(owner, peer.admin))).toEqual([403, "forbidden"]);
    expect((await restore(moderator, henry.id)).status).toBe(204);
  });
});
