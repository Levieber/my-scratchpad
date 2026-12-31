// The commands that take several ids: each is tried, and what worked is told from what didn't.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { finished } from "@test/cli/support";
import { apiOn, ROOT, spawnEnv, type TestServer, testServer } from "@test/support";

import type { Note } from "@/shared/domain/domain";

const TOKEN = "whole-account-token";
const dir = mkdtempSync(join(tmpdir(), "pad-several-"));
let server: TestServer;

beforeAll(async () => {
  server = await testServer({ token: TOKEN });
});
afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

const cli = [process.execPath, join(ROOT, "src/cli.ts")];
const run = (command: string[], more: Record<string, string> = {}) =>
  finished(
    Bun.spawn(command, {
      cwd: dir,
      env: spawnEnv({
        PAD_URL: server.url.origin,
        PAD_TOKEN: TOKEN,
        HOME: dir,
        XDG_CONFIG_HOME: dir,
        BUN: cli[0]!,
        CLI: cli[1]!,
        ...more,
      }),
      stdout: "pipe",
      stderr: "pipe",
    }),
  );
const pad = (...args: string[]) => run([...cli, ...args]);
/** A line for a shell, where `pad` is the program. */
const shell = (line: string) => run(["bash", "-c", `pad() { "$BUN" "$CLI" "$@"; }; ${line}`]);
const api = <T>(method: string, path: string, body?: unknown) =>
  apiOn(server.url, "human", TOKEN)<T>(method, path, body);
const notes = (count: number, tag = "several") =>
  Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const note = await api<Note>("POST", "/api/notes", { body: `${tag} ${i}`, tags: [tag] });
      return note.id;
    }),
  );
const lines = (text: string) => text.split("\n").filter(Boolean);
const trashed = async () =>
  ((await api("GET", "/api/trash")) as { notes: { id: string }[] }).notes.map((n) => n.id);

test("ls --ids prints the ids and nothing else, as JSON too, and not beside a count", async () => {
  const ids = await notes(3, "listed");
  const [lone, json, both] = await Promise.all([
    pad("ls", "--ids", "#listed"),
    pad("ls", "--ids", "#listed", "--json"),
    pad("ls", "--ids", "--count"),
  ]);
  expect(lone).toMatchObject({ code: 0, err: "" });
  expect(lines(lone.raw).toSorted()).toEqual(ids.toSorted());
  expect(JSON.parse(json.out).toSorted()).toEqual(ids.toSorted());
  expect(both).toMatchObject({ code: 1, raw: "", err: expect.stringContaining("--count") });
});

test("the ids of a search go into rm as they are, and none is never all", async () => {
  const ids = await notes(3, "old");
  const [kept] = await notes(1, "new");
  const remove = () => shell("pad rm $(pad ls --ids '#old')");
  const removed = await remove();
  expect(removed).toMatchObject({ code: 0, err: "" });
  expect(lines(removed.out)).toHaveLength(3);
  expect((await trashed()).toSorted()).toEqual(ids.toSorted());

  expect((await remove()).code).toBe(1);
  expect(await trashed()).not.toContain(kept);
  expect(await trashed()).toHaveLength(3);
});

test("rm and trash restore each take several", async () => {
  const ids = await notes(2);
  for (const command of [["rm"], ["trash", "restore"]] as const) {
    const { code, out, err } = await pad(...command, ...ids);
    expect([command, code, err, lines(out).length]).toEqual([command, 0, "", 2]);
  }
  expect(await trashed()).not.toContain(ids[0]);
});

test("trash purge takes several", async () => {
  const ids = await notes(2, "purged");
  await Promise.all(ids.map((id) => api("DELETE", `/api/notes/${id}`)));
  const { code, out, err } = await pad("trash", "purge", ...ids);
  expect([code, err, lines(out).length]).toEqual([0, "", 2]);
  expect(await trashed()).not.toContain(ids[0]);
  expect((await pad("show", ids[1]!)).code).toBe(1);
});

test("pin and unpin each take several", async () => {
  const pinned = await notes(2, "pinned");
  const pin = await pad("pin", ...pinned);
  expect([pin.code, pin.err, lines(pin.out).length]).toEqual([0, "", 2]);
  expect(((await api("GET", "/api/pins")) as Note[]).map((n) => n.id)).toEqual(pinned);

  const unpin = await pad("unpin", ...pinned);
  expect([unpin.code, unpin.err, lines(unpin.out).length]).toEqual([0, "", 2]);
  expect(await api("GET", "/api/pins")).toEqual([]);
});

test("one that fails doesn't stop the others, and exits 1", async () => {
  const [first, last] = await notes(2);
  const { code, out, err } = await pad("rm", first!, "no-such-note", last!);
  expect(code).toBe(1);
  expect(lines(out).map((line) => line.split(" ")[1])).toEqual([first, last]);
  expect(lines(err)).toEqual([expect.stringMatching(/^pad: no-such-note: /)]);

  const back = await pad("trash", "restore", "never-there", first!);
  expect([back.code, lines(back.out).length]).toEqual([1, 1]);
  expect(back.err).toMatch(/^pad: never-there: .*pad trash/);
});

test("trash purge deletes nothing when one of the names isn't in the trash", async () => {
  const [gone, live] = await notes(2);
  await api("DELETE", `/api/notes/${gone}`);
  const refused = await pad("trash", "purge", gone!, live!, "never-there");
  expect(refused).toMatchObject({ code: 1, raw: "" });
  expect(lines(refused.err)).toEqual([
    `pad: Not in the trash: "${live}", "never-there". Nothing was deleted (pad trash lists what is there).`,
  ]);
  expect(await trashed()).toContain(gone!);
  const [shown, purged] = await Promise.all([pad("show", live!), pad("trash", "purge", gone!)]);
  expect(shown.code).toBe(0);
  expect(purged.code).toBe(0);
  expect(await trashed()).not.toContain(gone);
});

test("a view's name without quotes is never read as other things to delete", async () => {
  for (const name of ["My", "view", "My view"]) {
    await pad("views", "add", name, "#x");
    await pad("views", "rm", name);
  }
  const views = async () =>
    ((await api("GET", "/api/trash")) as { views: { name: string }[] }).views.map((v) => v.name);
  const [note] = await notes(1);
  await pad("rm", note!);
  for (const command of ["purge", "restore"]) {
    const { code, raw, err } = await pad("trash", command, note!, "@my", "view");
    expect([command, code, raw]).toEqual([command, 1, ""]);
    expect(err).toContain(`pad trash ${command} "My view"`);
    expect(err).toContain("Nothing was changed");
  }
  expect((await views()).toSorted()).toEqual(["My", "My view", "view"]);
  expect(await trashed()).toContain(note!);

  // Quoted it is that view, and once it is gone the two names mean only themselves.
  expect((await pad("trash", "purge", "My view")).code).toBe(0);
  expect((await views()).toSorted()).toEqual(["My", "view"]);
  expect((await pad("trash", "purge", "My", "view")).code).toBe(0);
  expect(await views()).toEqual([]);
}, 20_000);

test("the same id twice is done once", async () => {
  const [id] = await notes(1);
  expect(await pad("rm", id!, id!)).toMatchObject({ code: 0, err: "" });
});

test("--json keeps the shape of one, and has a list for several", async () => {
  const [one, two, three] = await notes(3);
  expect(JSON.parse((await pad("rm", one!, "--json")).out)).toEqual({ deleted: one, trash: true });
  const { code, out, err } = await pad("rm", two!, "no-such-note", three!, "--json");
  expect(code).toBe(1);
  expect(JSON.parse(out)).toEqual([
    { deleted: two, trash: true },
    { deleted: three, trash: true },
  ]);
  expect(lines(err).map((line) => JSON.parse(line))).toEqual([
    expect.objectContaining({ id: "no-such-note", code: "noteNotFound" }),
  ]);
});

test("--if-match is the version of one note, so it is refused with several", async () => {
  const [one, two] = await notes(2);
  const { code, err } = await pad("rm", one!, two!, "--if-match", "2026-01-01T00:00:00Z");
  expect(code).toBe(1);
  expect(err).toContain("--if-match");
  expect((await pad("show", one!)).code).toBe(0);
});

test("a sign-in that ends half way stops it, and says how many are left", async () => {
  const create = (name: string) =>
    api<{ id: string; token: string }>("POST", "/api/tokens", {
      name,
      scopes: ["tokens:manage:self"],
    });
  const [own, b, c] = await Promise.all([create("own"), create("b"), create("c")]);
  const revoke = (...more: string[]) =>
    run([...cli, "token", "revoke", own.id, b.id, c.id, ...more], { PAD_TOKEN: own.token });
  const { code, out, err } = await revoke();
  expect([code, out]).toEqual([1, `Revoked token ${own.id}`]);
  expect(lines(err)).toEqual([
    expect.stringMatching(new RegExp(`^pad: ${b.id}: .*PAD_TOKEN`)),
    "pad: 1 more was not tried.",
  ]);
  const json = await revoke("--json");
  expect(JSON.parse(json.out)).toEqual([]);
  expect(JSON.parse(json.err)).toMatchObject({ id: own.id, not_tried: 2 });
  expect(await pad("token", "revoke", b.id, c.id)).toMatchObject({ code: 0, err: "" });
});

test("what refuses one for all of them is told once: a scope, or a server behind a proxy", async () => {
  const [ids, reads] = await Promise.all([
    notes(3, "refused"),
    api<{ token: string }>("POST", "/api/tokens", {
      name: "reads",
      scopes: ["notes:read:self"],
    }),
  ]);
  using proxy = Bun.serve({
    port: 0,
    fetch: () => new Response("<h1>Bad gateway</h1>", { status: 502 }),
  });
  const [lacking, down] = await Promise.all([
    run([...cli, "rm", ...ids], { PAD_TOKEN: reads.token }),
    run([...cli, "rm", ...ids], { PAD_URL: proxy.url.origin }),
  ]);
  expect(lacking).toMatchObject({ code: 1, raw: "" });
  expect(lines(lacking.err)).toEqual([
    expect.stringMatching(new RegExp(`^pad: ${ids[0]}: .*notes:delete:self`)),
    "pad: 2 more were not tried.",
  ]);
  expect(lines(down.err)).toEqual([
    `pad: ${ids[0]}: ${proxy.url.origin} answered 502, without saying why.`,
    "pad: 2 more were not tried.",
  ]);
});

test("a reader that leaves early doesn't leave half of them done", async () => {
  const ids = await notes(4, "piped");
  const { code } = await shell(`set -o pipefail; pad rm ${ids.join(" ")} | true`);
  expect(code).toBe(0);
  expect((await pad("ls", "#piped", "--count")).out).toBe("0");
});
