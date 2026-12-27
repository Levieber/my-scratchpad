// `bun run rehearse`, as real processes started from a terminal set up for a real server: nothing it
// is told there may reach what the rehearsal starts.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { askedFor, bareEnv } from "@scripts/rehearse";
import { finished, snapshot } from "@test/cli/support";
import { ROOT, spawnEnv } from "@test/support";

const dir = mkdtempSync(join(tmpdir(), "pad-rehearse-"));
const real = join(dir, "real");
const home = join(dir, "rehearsal");
/** The real server and the real bucket: nothing may ever ask them. */
const asked: string[] = [];
const theirs = Bun.serve({
  port: 0,
  fetch: (req) => {
    asked.push(req.url);
    return new Response("no", { status: 500 });
  },
});
const signIn = join(real, ".config", "scratchpad", "config.json");
const env = spawnEnv({
  HOME: real,
  XDG_CONFIG_HOME: join(real, ".config"),
  XDG_DATA_HOME: join(real, "data"),
  // Where Bun keeps what it installs, found through the home otherwise.
  BUN_INSTALL_CACHE_DIR:
    process.env["BUN_INSTALL_CACHE_DIR"] ?? join(process.env["HOME"]!, ".bun/install/cache"),
  BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0",
  PAD_REHEARSAL_HOME: home,
  PAD_URL: theirs.url.origin,
  PAD_TOKEN: "their-token",
  PAD_AGENT: "codex",
  PAD_DB: join(real, "pad.db"),
  PAD_PORT: theirs.url.port,
  PORT: theirs.url.port,
  PAD_HOST: "0.0.0.0",
  PAD_PUBLIC_URL: theirs.url.origin,
  PAD_SETUP_TOKEN: "their-setup-token",
  PAD_REPLACES_SERVER: "their-server",
  ...Object.fromEntries(
    ["PAD_BACKUP", "PAD_FILE"].flatMap((bucket) => [
      [`${bucket}_BUCKET`, "theirs"],
      [`${bucket}_ENDPOINT`, theirs.url.origin],
      [`${bucket}_ACCESS_KEY_ID`, "their-key"],
      [`${bucket}_SECRET_ACCESS_KEY`, "their-secret"],
      [`${bucket}_URL_STYLE`, "path"],
    ]),
  ),
  NODE_ENV: "production",
});

const start = (...args: string[]) =>
  Bun.spawn([process.execPath, "scripts/rehearse.ts", ...args], {
    cwd: ROOT,
    env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
const rehearse = (...args: string[]) => finished(start(...args));
const as = async (who: string, ...args: string[]) => {
  const { code, out, err } = await rehearse("pad", "--as", who, ...args, "--json");
  if (code !== 0) throw new Error(err);
  return JSON.parse(out);
};

/** Waits for a rehearsal to say it is ready. */
const ready = async (proc: ReturnType<typeof start>) => {
  let said = "";
  for await (const chunk of proc.stderr.pipeThrough(new TextDecoderStream())) {
    said += chunk;
    if (said.includes("rehearse stop")) return said;
  }
  throw new Error(`it ended before it was ready: ${said}`);
};

let before: Map<string, string>;
beforeAll(() => {
  mkdirSync(join(real, ".config", "scratchpad"), { recursive: true });
  writeFileSync(signIn, JSON.stringify({ url: theirs.url.origin, token: "their-token" }));
  before = snapshot(real);
});
afterAll(async () => {
  await rehearse("stop");
  await theirs.stop(true);
  rmSync(dir, { recursive: true, force: true });
});

const titles = (notes: { title: string }[]) => notes.map(({ title }) => title).toSorted();

test("two accounts, on a server the terminal's settings don't reach, through versions and back", async () => {
  const running = start("--from", "HEAD");
  await ready(running);
  const url = JSON.parse(readFileSync(join(home, "state.json"), "utf8")).url as string;

  const seen = async () => ({
    admin: await as("admin", "ls"),
    member: await as("member", "ls"),
    files: [await as("admin", "files"), await as("member", "files")],
    trash: [await as("admin", "trash"), await as("member", "trash")],
  });
  const first = await seen();
  for (const who of ["admin", "member"] as const) {
    expect((await as(who, "status")).url).toBe(url);
    const other = who === "admin" ? "member" : "admin";
    expect(titles(first[who])).toContain(`${who}'s page`);
    expect(JSON.stringify(first[who])).not.toContain(`${other}'s`);
  }
  expect(first.files.map((f) => JSON.stringify(f))).toEqual([
    expect.stringContaining("admin.txt"),
    expect.stringContaining("member.txt"),
  ]);
  expect(first.trash.map((t) => JSON.stringify(t))).toEqual([
    expect.stringContaining("admin's deleted note"),
    expect.stringContaining("member's deleted note"),
  ]);
  // One archive in both: its ids were free for the first alone.
  const imported = (notes: { id: string; title: string }[]) =>
    notes.find(({ title }) => title === "Imported page")!.id;
  expect(imported(first.admin)).toBe("SharedPage1");
  expect(imported(first.member)).not.toBe("SharedPage1");

  for (const version of ["branch", "HEAD"]) {
    expect((await rehearse("on", version)).code).toBe(0);
    expect(await seen()).toEqual(first);
  }

  const second = await rehearse();
  expect([second.code, second.err]).toEqual([1, expect.stringContaining("running already")]);
  const nowhere = await rehearse("on", "no-such-version");
  expect([nowhere.code, nowhere.err]).toEqual([1, expect.stringContaining("no-such-version")]);
  expect(titles(await as("admin", "ls"))).toEqual(titles(first.admin));

  expect((await rehearse("stop")).code).toBe(0);
  expect(await running.exited).toBe(0);
  expect(existsSync(home)).toBe(false);
  expect(await fetch(url).catch(() => "nobody")).toBe("nobody");
  expect(asked).toEqual([]);
  expect(snapshot(real)).toEqual(before);
}, 120_000);

test("ended while it starts, it leaves nothing", async () => {
  const running = start();
  while (!existsSync(join(home, "pad.db"))) await Bun.sleep(5);
  // It holds the folder already: another start doesn't take it for a leftover.
  expect((await rehearse()).err).toContain("running already");
  running.kill("SIGTERM");
  expect(await running.exited).toBe(0);
  expect(existsSync(home)).toBe(false);
}, 60_000);

test("killed outright, its server ends too, and the next one deletes what it left", async () => {
  const running = start();
  await ready(running);
  const { url } = JSON.parse(readFileSync(join(home, "state.json"), "utf8")) as { url: string };
  running.kill("SIGKILL");
  await running.exited;
  const answers = () =>
    fetch(url).then(
      () => true,
      () => false,
    );
  while (await answers()) await Bun.sleep(50);

  const next = start();
  expect(await ready(next)).toContain("cut short");
  expect((await rehearse("stop")).code).toBe(0);
  expect(existsSync(home)).toBe(false);
}, 60_000);

test("a folder that isn't a rehearsal's is refused, not deleted", async () => {
  mkdirSync(home);
  writeFileSync(join(home, "mine.txt"), "mine");
  const { code, err } = await rehearse();
  expect([code, err]).toEqual([1, expect.stringContaining("isn't a rehearsal's folder")]);
  expect(existsSync(join(home, "mine.txt"))).toBe(true);
  rmSync(home, { recursive: true });
});

test("with none running, the other commands say how to start one", async () => {
  for (const args of [["pad", "ls"], ["on", "HEAD"], ["stop"]]) {
    const { code, err } = await rehearse(...args);
    expect([code, err]).toEqual([1, expect.stringContaining("`bun run rehearse` starts one")]);
  }
  expect(asked).toEqual([]);
});

describe("what it is given", () => {
  test("a setting that isn't known to be harmless isn't passed on", () => {
    const given = bareEnv({ PATH: "/bin", HOME: "/home/me", ANYTHING_NEW: "/home/me" }, "/own");
    expect(given["PATH"]).toBe("/bin");
    expect(JSON.stringify(given)).not.toContain("/home/me");
  });

  test("pad's own arguments are pad's, and what makes no sense is refused", () => {
    expect(askedFor([])).toEqual({ kind: "start", from: undefined });
    expect(askedFor(["pad", "ls", "--as", "x"])).toEqual({
      kind: "pad",
      as: "admin",
      args: ["ls", "--as", "x"],
    });
    expect(askedFor(["pad", "--as", "member", "ls"])).toEqual({
      kind: "pad",
      as: "member",
      args: ["ls"],
    });
    for (const args of [["--from"], ["on"], ["pad", "--as", "owner", "ls"], ["stop", "it"], ["x"]])
      expect(askedFor(args)).toBeUndefined();
  });
});
