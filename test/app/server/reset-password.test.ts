// `reset-password`, run as whoever keeps the server runs it: a process of its own on the server's
// database, with or without the server up.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ROOT, spawnEnv } from "@test/support";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import { sqlite } from "@/app/storage/sqlite";
import { Store } from "@/app/storage/store";
import { hashOpaqueToken } from "@/modules/access/server/auth";

const dir = mkdtempSync(join(tmpdir(), "pad-reset-"));
const db = join(dir, "pad.db");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const onDb = <A, E>(effect: Effect.Effect<A, E, Store>) =>
  Effect.runPromise(effect.pipe(Effect.provide(Store.layer(db))) as Effect.Effect<A>);

const add = (id: string, role: string) =>
  Effect.runPromise(
    Effect.flatMap(
      SqlClient.SqlClient,
      (sql) => sql`INSERT INTO users (id, username, name, password_hash, role_id, created_at)
                   VALUES (${id}, ${id}, ${id}, 'x', ${role}, '2026-01-01')`,
    ).pipe(Effect.provide(sqlite(db))) as Effect.Effect<unknown>,
  );

const run = async (args: string[], entry = "src/server.ts", file = db) => {
  const proc = Bun.spawn(["bun", entry, ...args], {
    cwd: ROOT,
    env: spawnEnv({ PAD_DB: file, PAD_PUBLIC_URL: "https://pad.example.com" }),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { out, err, code };
};

const LINK = /https:\/\/pad\.example\.com\/reset#(\S+)/;

beforeAll(async () => {
  await onDb(
    Effect.flatMap(Store, (store) =>
      store.setupOwner({ username: "levi", passwordHash: "old-hash" }),
    ),
  );
  await add("mia", "member");
});

test("prints a link that resets the one account nobody ranks above", async () => {
  const { out, code } = await run(["reset-password"]);
  expect(code).toBe(0);
  const token = LINK.exec(out)![1]!;
  const used = await onDb(
    Effect.flatMap(Store, (store) => store.acceptReset(hashOpaqueToken(token), "new-hash")),
  );
  expect(used).toEqual({ user_id: "owner", username: "levi", created_by: null });
  const levi = await onDb(Effect.flatMap(Store, (store) => store.getUser("owner")));
  expect(Option.getOrThrow(levi).password_hash).toBe("new-hash");
}, 20_000);

test("resets nobody else: they have someone to ask", async () => {
  const [other, unknown] = await Promise.all([
    run(["reset-password", "mia"], "src/services.ts"),
    run(["reset-password", "nobody"]),
  ]);
  for (const { out, err, code } of [other, unknown]) {
    expect([out, code]).toEqual(["", 1]);
    expect(err).toContain("nobody ranks above: levi");
  }
}, 20_000);

test("asks which account when several rank highest", async () => {
  await add("noa", "admin");
  const [unsaid, said] = await Promise.all([
    run(["reset-password"]),
    run(["reset-password", " Noa "]),
  ]);
  expect([unsaid.code, unsaid.err.trim()]).toEqual([1, "Say which account: noa, levi"]);
  expect(said.out).toContain("new password for noa");
  expect(said.out).toMatch(LINK);
}, 20_000);

test("makes no database where there is none, and starts no server for a mistyped command", async () => {
  const missing = join(dir, "missing.db");
  const [none, typo] = await Promise.all([
    run(["reset-password"], undefined, missing),
    run(["reset-pasword"]),
  ]);
  expect([none.code, existsSync(missing)]).toEqual([1, false]);
  expect(none.err).toContain(`No database at ${missing}`);
  expect(typo.code).toBe(1);
  expect(typo.err).toContain("usage: reset-password [username]");
}, 20_000);
