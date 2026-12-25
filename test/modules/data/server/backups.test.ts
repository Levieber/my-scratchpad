import { afterEach, describe, expect, test } from "bun:test";

import { memoryBucket, type TestServer, testServer, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Logger from "effect/Logger";
import * as TestClock from "effect/testing/TestClock";

import { Store } from "@/app/storage/store";
import { DEFAULT_OWNER_ID, MEMBER_ROLE_ID } from "@/modules/access/storage/users";
import type { ExportArchive } from "@/modules/data/domain/archive";
import {
  type Backup,
  BACKUP_EVERY,
  backupLoop,
  backupName,
  createBackupTrigger,
  PREFIX,
  prunable,
  takeBackup,
} from "@/modules/data/server/backups";
import { LINK_HEADER } from "@/shared/domain/pages";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const servers: TestServer[] = [];
let store: Awaited<ReturnType<typeof testStore>> | undefined;

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
  await store?.dispose();
  store = undefined;
});

async function boot(options: Parameters<typeof testServer>[0] = {}) {
  const server = await testServer(options);
  servers.push(server);
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(new URL(path, server.url), {
      method,
      headers: {
        ...(options.token && { authorization: `Bearer ${options.token}` }),
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return res;
  };
  return { server, call };
}

/** Backups every six hours from `from` to `to` (ms), newest first, as `listBackups` gives them. */
const every6h = (from: number, to: number): Backup[] => {
  const out: Backup[] = [];
  for (let t = from; t <= to; t += 6 * HOUR) {
    const taken_at = new Date(t).toISOString();
    out.push({ name: backupName(taken_at, DEFAULT_OWNER_ID), taken_at, bytes: 1 });
  }
  return out.toReversed();
};

const unzip = (data: Uint8Array): ExportArchive =>
  JSON.parse(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(data))));

/** Waits, in real time, for what a forked fiber does between two moves of the test clock. */
async function until(check: () => boolean) {
  for (let i = 0; i < 200 && !check(); i++) await Bun.sleep(5);
  expect(check()).toBe(true);
}

describe("the rule backups are kept by", () => {
  const now = Date.parse("2027-06-15T12:00:00.000Z");
  const all = every6h(now - 500 * DAY, now);
  const drop = new Set(prunable(all, now));
  const kept = all.filter((b) => !drop.has(b));
  const age = (b: Backup) => now - Date.parse(b.taken_at);

  test("keeps every backup of the last 7 days", () => {
    const recent = all.filter((b) => age(b) <= 7 * DAY);
    expect(recent.length).toBeGreaterThan(27);
    for (const b of recent) expect(kept).toContain(b);
  });

  test("keeps one a day for 60 days, so a delete noticed after the 30-day trash is still in one", () => {
    const days = new Set(
      kept.filter((b) => age(b) <= 60 * DAY).map((b) => b.taken_at.slice(0, 10)),
    );
    expect(days.size).toBe(61);
    const daily = kept.filter((b) => age(b) > 7 * DAY && age(b) <= 60 * DAY);
    expect(new Set(daily.map((b) => b.taken_at.slice(0, 10))).size).toBe(daily.length);
  });

  test("keeps one a month for 13 months, and nothing older", () => {
    const old = kept.filter((b) => age(b) > 60 * DAY);
    expect(new Set(old.map((b) => b.taken_at.slice(0, 7))).size).toBe(old.length);
    expect(old.length).toBeGreaterThanOrEqual(11);
    expect(Math.max(...kept.map(age))).toBeLessThanOrEqual(396 * DAY);
  });

  test("never deletes the newest backup, however old it is", () => {
    const lone = every6h(now - 900 * DAY, now - 900 * DAY);
    expect(prunable(lone, now)).toEqual([]);
  });
});

describe("taking backups", () => {
  test("a backup is the whole export, history included, and restores with an import", async () => {
    const { bucket, objects } = memoryBucket();
    const source = await boot({ bucket });
    const note = await (
      await source.call("POST", "/api/notes", { body: "# Kept\nfirst", tags: ["plan"] })
    ).json();
    await source.call("PATCH", `/api/notes/${note.id}`, { body: "# Kept\nsecond" });
    await source.call("POST", "/api/views", { name: "Plans", query: "#plan" });
    await source.call("PUT", `/api/pins/${note.id}`);

    const written = await source.server.run(Effect.flatMap(Store, (s) => takeBackup(s, bucket)));
    const backup = written[0]!;
    expect([...objects.keys()]).toEqual([PREFIX + backup.name]);
    const archive = unzip(objects.get(PREFIX + backup.name)!);
    expect(archive.notes[0]?.revisions?.at(-1)?.body).toBe("# Kept\nsecond");
    expect(archive.views.map((v) => v.name)).toEqual(["Plans"]);
    expect(archive.pins.map((p) => p.note_id)).toEqual([note.id]);

    // The restore: a fresh deployment, the backup imported as `pad import` sends it.
    const target = await boot();
    const imported = await target.call("POST", "/api/import", archive);
    expect(await imported.json()).toMatchObject({ created: 1, views: { created: 1 } });
    const restored = await (await target.call("GET", "/api/export")).json();
    expect(restored.notes).toEqual(archive.notes);
    expect(restored.views).toEqual(archive.views);
    expect(restored.pins).toEqual(archive.pins);
  });

  test("one at start when none is recent, then one every six hours, pruned as it goes", async () => {
    store = await testStore("2027-01-01T00:00:00.000Z");
    const { bucket, objects } = memoryBucket();
    // One from two years ago: the rule lets it go once a newer one exists.
    objects.set(
      PREFIX + backupName("2025-01-01T00:00:00.000Z", DEFAULT_OWNER_ID),
      new Uint8Array([1]),
    );
    const fiber = await store.run(
      Effect.flatMap(Store, (s) => Effect.forkDetach(backupLoop(s, bucket))),
    );
    await until(() =>
      objects.has(PREFIX + backupName("2027-01-01T00:00:00.000Z", DEFAULT_OWNER_ID)),
    );
    await until(() => objects.size === 1);
    await store.run(TestClock.adjust(BACKUP_EVERY - 1));
    expect(objects.size).toBe(1);
    await store.run(TestClock.adjust(1));
    await until(() =>
      objects.has(PREFIX + backupName("2027-01-01T06:00:00.000Z", DEFAULT_OWNER_ID)),
    );
    await store.run(Fiber.interrupt(fiber));
  });

  test("after a restart it waits for the newest backup to be six hours old", async () => {
    store = await testStore("2027-01-01T03:00:00.000Z");
    const { bucket, objects } = memoryBucket();
    objects.set(
      PREFIX + backupName("2027-01-01T00:00:00.000Z", DEFAULT_OWNER_ID),
      new Uint8Array([1]),
    );
    const fiber = await store.run(
      Effect.flatMap(Store, (s) => Effect.forkDetach(backupLoop(s, bucket))),
    );
    await Bun.sleep(20);
    expect(objects.size).toBe(1);
    await store.run(TestClock.adjust(3 * HOUR));
    await until(() =>
      objects.has(PREFIX + backupName("2027-01-01T06:00:00.000Z", DEFAULT_OWNER_ID)),
    );
    await store.run(Fiber.interrupt(fiber));
  });

  test("an account whose backup failed gets it at the next try, not six hours later", async () => {
    store = await testStore("2027-01-01T00:00:00.000Z");
    const { bucket, objects } = memoryBucket();
    const bob = await store.run(Effect.flatMap(Store, (s) => s.createUser("Bob", MEMBER_ROLE_ID)));
    const cat = await store.run(Effect.flatMap(Store, (s) => s.createUser("Cat", MEMBER_ROLE_ID)));
    let refused = false;
    const write = (key: string, data: Uint8Array, type: string) => {
      if (refused || !key.includes(bob.id)) return bucket.write(key, data, type);
      refused = true;
      return Promise.reject(new Error("refused once"));
    };
    const fiber = await store.run(
      Effect.flatMap(Store, (s) => Effect.forkDetach(backupLoop(s, { ...bucket, write }))),
    );
    const keys = (at: string, ...ids: string[]) =>
      ids.map((id) => PREFIX + backupName(`2027-01-01T${at}:00.000Z`, id));
    const first = keys("00:00", DEFAULT_OWNER_ID, cat.id);
    await until(() => objects.size === 2);
    expect([...objects.keys()].toSorted()).toEqual(first.toSorted());
    // Asleep until the next try.
    await Bun.sleep(20);
    await store.run(TestClock.adjust(15 * 60 * 1000));
    await until(() => objects.size === 3);
    expect(objects.has(keys("00:15", bob.id)[0]!)).toBe(true);
    await store.run(Fiber.interrupt(fiber));
  });

  test("a failure that isn't the bucket's doesn't end the backups", async () => {
    store = await testStore("2027-01-01T00:00:00.000Z");
    const { bucket, objects } = memoryBucket();
    let failures = 0;
    const fiber = await store.run(
      Effect.flatMap(Store, (s) => {
        const users = Effect.suspend(() =>
          ++failures === 1 ? Effect.die(new Error("the database is busy")) : s.users,
        );
        return Effect.forkDetach(backupLoop({ ...s, users }, bucket));
      }),
    );
    await until(() => failures === 1);
    await Bun.sleep(20);
    await store.run(TestClock.adjust(15 * 60 * 1000));
    await until(() => objects.size === 1);
    await store.run(Fiber.interrupt(fiber));
  });

  test("a bucket that is down is tried again later, and the loop goes on", async () => {
    store = await testStore("2027-01-01T00:00:00.000Z");
    const { bucket, objects, state } = memoryBucket();
    state.down = true;
    const jobs: unknown[] = [];
    const quiet = Logger.layer([
      Logger.map(Logger.formatStructured, ({ message, annotations }) => {
        if (message === "job") jobs.push([annotations["job"], annotations["ok"]]);
      }),
    ]);
    const fiber = await store.run(
      Effect.flatMap(Store, (s) =>
        Effect.forkDetach(backupLoop(s, bucket).pipe(Effect.provide(quiet))),
      ),
    );
    await Bun.sleep(20);
    state.down = false;
    await store.run(TestClock.adjust(15 * 60 * 1000));
    await until(() =>
      objects.has(PREFIX + backupName("2027-01-01T00:15:00.000Z", DEFAULT_OWNER_ID)),
    );
    await until(() => jobs.length === 2);
    expect(jobs).toEqual([
      ["backup", false],
      ["backup", true],
    ]);
    await store.run(Fiber.interrupt(fiber));
  });
});

describe("backups API", () => {
  test("lists and serves only the signed-in user's own backups, ignoring unrecognized keys", async () => {
    const { bucket, objects } = memoryBucket();
    const { call } = await boot({ bucket, token: "t" });
    const older = backupName("2026-11-30T00:00:00.000Z", DEFAULT_OWNER_ID);
    const newer = backupName("2026-12-01T00:00:00.000Z", DEFAULT_OWNER_ID);
    const otherUser = backupName("2026-12-02T00:00:00.000Z", "other-user");
    const legacyRoot = "pad-2026-12-03T00-00-00-000Z.json.gz";
    objects.set(PREFIX + older, Bun.gzipSync("[]"));
    objects.set(PREFIX + newer, Bun.gzipSync("[1]"));
    objects.set(PREFIX + otherUser, Bun.gzipSync("[2]"));
    objects.set(PREFIX + legacyRoot, Bun.gzipSync("[3]"));
    objects.set(`${PREFIX}notes.txt`, new Uint8Array([1]));
    objects.set(`images/${newer}`, new Uint8Array([1]));

    const list = await (await call("GET", "/api/backups")).json();
    expect(list).toMatchObject({ enabled: true, every_hours: 6 });
    expect(list.keep).toContain("13 months");
    expect(list.backups.map((b: Backup) => b.name)).toEqual([newer, older]);
    expect(list.backups[0].taken_at).toBe("2026-12-01T00:00:00.000Z");

    const file = await call("GET", `/api/backups/${newer}`);
    expect(file.headers.get("content-type")).toBe("application/gzip");
    expect(file.headers.get("content-disposition")).toContain(newer);
    expect(Bun.gunzipSync(new Uint8Array(await file.arrayBuffer()))).toEqual(
      new TextEncoder().encode("[1]"),
    );
    for (const name of [
      "notes.txt",
      otherUser,
      legacyRoot,
      backupName("2020-01-01T00:00:00.000Z", DEFAULT_OWNER_ID),
    ]) {
      const missing = await call("GET", `/api/backups/${name}`);
      expect(missing.status).toBe(404);
      expect((await missing.json()).error).toBe("backupNotFound");
    }
  });

  test("POST /api/backups triggers a snapshot returning aggregate counts and enforces cooldown", async () => {
    const { bucket, objects } = memoryBucket();
    const { call } = await boot({ bucket, token: "t" });
    const res = await call("POST", "/api/backups");
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ count: 1, pruned: 0 });
    expect(typeof body["taken_at"]).toBe("string");
    expect(typeof body["bytes"]).toBe("number");
    expect(body).not.toHaveProperty("name");
    expect(body).not.toHaveProperty("backups");
    expect(objects.size).toBe(1);

    const again = await call("POST", "/api/backups");
    expect(again.status).toBe(429);
    expect((await again.json()).error).toBe("tooManyRequests");
    expect(Number(again.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  test("createBackupTrigger releases cooldown after the configured window", async () => {
    store = await testStore("2027-01-01T00:00:00.000Z");
    const { bucket } = memoryBucket();
    const trigger = await store.run(
      Effect.flatMap(Store, (s) => Effect.succeed(createBackupTrigger(s, bucket, 60_000))),
    );
    const first = await store.run(trigger());
    expect(first.count).toBe(1);
    await store.run(TestClock.adjust(60_000));
    const second = await store.run(trigger());
    expect(second.count).toBe(1);
  });

  test("POST /api/backups returns 503 when no backup bucket is configured", async () => {
    const { call } = await boot({ token: "t" });
    const res = await call("POST", "/api/backups");
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("backupsDisabled");
  });

  test("members can read their own backups but cannot trigger a full backup", async () => {
    const { bucket, objects } = memoryBucket();
    const { call, server } = await boot({ bucket, token: "t" });
    const inviteRes = await call("POST", "/api/invites", { role_id: "member" });
    const invite = (await inviteRes.json()) as { token: string };
    const acceptRes = await fetch(new URL("/api/invites/accept", server.url), {
      method: "POST",
      headers: { "content-type": "application/json", [LINK_HEADER]: invite.token },
      body: JSON.stringify({ username: "alice", password: "alice-long-password", name: "Alice" }),
    });
    expect(acceptRes.status).toBe(201);
    const alice = (await acceptRes.json()) as { id: string };
    const aliceCookie = acceptRes.headers.getSetCookie()[0]!.split(";")[0]!;
    const adminBackup = backupName("2026-12-01T00:00:00.000Z", DEFAULT_OWNER_ID);
    const aliceBackup = backupName("2026-12-01T01:00:00.000Z", alice.id);
    objects.set(PREFIX + adminBackup, Bun.gzipSync("[0]"));
    objects.set(PREFIX + aliceBackup, Bun.gzipSync("[1]"));

    const listRes = await fetch(new URL("/api/backups", server.url), {
      headers: { cookie: aliceCookie },
    });
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as { backups: Backup[] };
    expect(list.backups.map((b) => b.name)).toEqual([aliceBackup]);

    const otherRes = await fetch(new URL(`/api/backups/${adminBackup}`, server.url), {
      headers: { cookie: aliceCookie },
    });
    expect(otherRes.status).toBe(404);

    const triggerRes = await fetch(new URL("/api/backups", server.url), {
      method: "POST",
      headers: { cookie: aliceCookie, origin: server.url.origin },
    });
    expect(triggerRes.status).toBe(403);
  });

  test("needs the token, and says so when backups are off", async () => {
    const { server } = await boot({ token: "t" });
    expect((await fetch(new URL("/api/backups", server.url))).status).toBe(401);
    const off = await fetch(new URL("/api/backups", server.url), {
      headers: { authorization: "Bearer t" },
    });
    expect(await off.json()).toMatchObject({ enabled: false, backups: [] });
  });

  test("a bucket that can't be reached is a 502, its error only in the log", async () => {
    const { bucket, state } = memoryBucket();
    const { call, server } = await boot({ bucket });
    state.down = true;
    const res = await call("GET", "/api/backups");
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("backupsUnavailable");
    expect(
      server.logs.some(
        (l) => Array.isArray(l.message) && l.message[0] === "backup bucket unreachable",
      ),
    ).toBe(true);
  });
});
