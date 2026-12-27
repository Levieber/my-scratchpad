import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { memoryBucket } from "@test/support";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { claimBucket, OWNER_KEY, ownedBucket, serverId } from "@/shared/server/bucket-owner";

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "pad-owner-"))));
afterEach(() => {
  setSystemTime();
  rmSync(dir, { recursive: true, force: true });
});

type Memory = ReturnType<typeof memoryBucket>;
const bytes = new Uint8Array([1]);
const on = ({ bucket }: Memory, id: string, replaces?: string) =>
  ownedBucket(bucket, { name: "notes", id, replaces });
const starts = async (owned: ReturnType<typeof on>, wait?: Duration.Input) =>
  Exit.isSuccess(await Effect.runPromiseExit(claimBucket(owned, wait)));
const markIn = ({ objects }: Memory) => new TextDecoder().decode(objects.get(OWNER_KEY));

test("a second server on a bucket stops, and changes nothing in it", async () => {
  const memory = memoryBucket();
  const first = on(memory, "first");
  expect(await starts(first)).toBe(true);
  await first.bucket.write("files/owner/a", bytes, "text/plain");
  const before = [...memory.objects];

  const second = on(memory, "second");
  expect(await starts(second)).toBe(false);
  await expect(second.bucket.write("files/owner/b", bytes, "text/plain")).rejects.toThrow(
    "belongs to",
  );
  await expect(second.bucket.remove("files/owner/a")).rejects.toThrow("PAD_REPLACES_SERVER=first");
  expect([...memory.objects]).toEqual(before);
  expect(await starts(on(memory, "first"))).toBe(true);
});

test("a bucket in use before there were marks is taken with what it holds", async () => {
  const memory = memoryBucket();
  memory.objects.set("backups/pad-owner-x.json.gz", bytes);
  expect(await starts(on(memory, "first"))).toBe(true);
  expect(markIn(memory)).toBe("first");
  expect(memory.objects.has("backups/pad-owner-x.json.gz")).toBe(true);
});

test("a server that replaces another takes its bucket over, and the other one stops changing it", async () => {
  const memory = memoryBucket();
  const old = on(memory, "old");
  await starts(old);
  expect(await starts(on(memory, "new", "somebody-else"))).toBe(false);
  expect(await starts(on(memory, "new", "old"))).toBe(true);
  expect(markIn(memory)).toBe("new");

  setSystemTime(new Date(Date.now() + 6 * 60 * 1000));
  await expect(old.bucket.remove("files/owner/a")).rejects.toThrow("belongs to");
  // Left in the settings, it takes nothing from whoever comes next.
  memory.objects.set(OWNER_KEY, new TextEncoder().encode("third"));
  expect(await starts(on(memory, "new", "old"))).toBe(false);
});

test("a bucket that doesn't answer is nobody else's: the server starts, and asks before changing it", async () => {
  const memory = memoryBucket();
  await starts(on(memory, "first"));
  memory.state.down = true;
  const [mine, other] = [on(memory, "first"), on(memory, "second")];
  expect([await starts(mine), await starts(other)]).toEqual([true, true]);
  memory.state.down = false;
  await mine.bucket.write("files/owner/a", bytes, "text/plain");
  await expect(other.bucket.remove("files/owner/a")).rejects.toThrow("belongs to");
  expect(memory.objects.has("files/owner/a")).toBe(true);

  const silent = { ...memory.bucket, list: () => new Promise<never>(() => {}) };
  expect(await starts(ownedBucket(silent, { name: "notes", id: "first" }), "20 millis")).toBe(true);
});

test("a mark that is listed and can't be read is not taken for a missing one", async () => {
  const memory = memoryBucket();
  await starts(on(memory, "first"));
  const unreadable = { ...memory.bucket, read: async () => undefined };
  const second = ownedBucket(unreadable, { name: "notes", id: "second" });
  await expect(second.bucket.remove("files/owner/a")).rejects.toThrow("could not be read");
  expect(markIn(memory)).toBe("first");
});

test("a copy of the database is another server, and the same one keeps its id", () => {
  const db = join(dir, "pad.db");
  writeFileSync(db, "");
  const id = serverId(db);
  expect(serverId(db)).toBe(id);
  const copy = join(dir, "copy", "pad.db");
  expect(serverId(copy)).not.toBe(id);
  copyFileSync(db, join(dir, "test.db"));
  expect(serverId(join(dir, "test.db"))).not.toBe(id);
});
