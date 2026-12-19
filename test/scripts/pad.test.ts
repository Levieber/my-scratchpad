// `bun run pad`: the CLI from source in a home of its own, so that trying a change can't reach the
// notes, the sign-in or the agents of whoever is developing it.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ownEnv, planOf } from "@scripts/pad";
import { snapshot } from "@test/cli/support";
import { ROOT, spawnEnv, testServer, type TestServer } from "@test/support";

const dir = mkdtempSync(join(tmpdir(), "pad-dev-"));
const real = join(dir, "real");
const path = join(dir, "path");
let local: TestServer;
/** Where the person's own sign-in points: nothing may ever ask it. */
let theirs: ReturnType<typeof Bun.serve>;
const asked: string[] = [];
let before: Map<string, string>;

beforeAll(async () => {
  local = await testServer();
  theirs = Bun.serve({
    port: 0,
    fetch: (req) => {
      asked.push(req.url);
      return new Response("no", { status: 500 });
    },
  });
  const config = join(real, ".config", "scratchpad");
  mkdirSync(join(config, "agents"), { recursive: true });
  const signIn = JSON.stringify({ url: theirs.url.origin, token: "their-token" });
  writeFileSync(join(config, "config.json"), signIn);
  writeFileSync(join(config, "agents", "codex.json"), signIn);
  mkdirSync(join(real, ".codex"));
  writeFileSync(join(real, ".codex", "AGENTS.md"), "# Mine\n");
  before = snapshot(real);
  // A version manager's `bun`, which needs the person's home to start.
  mkdirSync(path);
  writeFileSync(join(path, "bun"), `#!/bin/sh\n[ "$HOME" = "${real}" ] || exit 70\nexit 71\n`);
  chmodSync(join(path, "bun"), 0o755);
});
afterAll(async () => {
  await local.stop();
  await theirs.stop(true);
  rmSync(dir, { recursive: true, force: true });
});

const run = async (own: string, args: string[], env: Record<string, string> = {}) => {
  const proc = Bun.spawn([process.execPath, "scripts/pad.ts", ...args], {
    cwd: ROOT,
    env: spawnEnv({
      HOME: real,
      XDG_CONFIG_HOME: join(real, ".config"),
      CODEX_HOME: join(real, ".codex"),
      CLAUDE_CONFIG_DIR: join(real, ".claude"),
      PATH: path,
      // Bun's own cache, which it would keep in the home it is started in.
      BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0",
      PAD_DEV_HOME: own,
      PAD_PORT: local.url.port,
      PAD_URL: theirs.url.origin,
      PAD_TOKEN: "their-token",
      PAD_TOKEN_FILE: join(real, ".config", "scratchpad", "config.json"),
      PAD_AGENT: "codex",
      ...env,
    }),
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  return { code: await proc.exited, out: out.trim(), err: err.trim() };
};

const untouched = () => {
  expect(asked).toEqual([]);
  expect(snapshot(real)).toEqual(before);
};

describe("bun run pad", () => {
  test("uses the local server, and nothing of the person's: home, sign-in, PAD_URL or PAD_TOKEN", async () => {
    const own = join(dir, "notes");
    const status = JSON.parse((await run(own, ["status", "--json"])).out);
    expect(status).toMatchObject({
      url: `http://127.0.0.1:${local.url.port}`,
      reachable: true,
      auth: "none",
      agent: null,
      config: join(own, ".config", "scratchpad", "config.json"),
    });
    const made = await run(own, ["add", "tried", "--json"]);
    expect([made.code, JSON.parse(made.out).author]).toEqual([0, "human"]);
    untouched();
  });

  test("another server is used only once it is named", async () => {
    const own = join(dir, "named");
    const other = await testServer();
    expect((await run(own, ["login", other.url.origin])).code).toBe(0);
    expect(JSON.parse((await run(own, ["status", "--json"])).out).url).toBe(other.url.origin);
    await other.stop();
    untouched();
  });

  test("agents are set up, listed and removed in that home alone, run from the source", async () => {
    const own = join(dir, "agents");
    expect((await run(own, ["agent", "add", "codex", "opencode"])).code).toBe(0);
    const config = Bun.TOML.parse(await Bun.file(join(own, ".codex", "config.toml")).text());
    expect(config).toMatchObject({
      mcp_servers: {
        scratchpad: {
          command: process.execPath,
          args: [join(ROOT, "src", "cli.ts"), "mcp", "--agent", "codex"],
        },
      },
    });
    const { out } = await run(own, ["agent", "list", "--json"]);
    expect(JSON.parse(out).find((a: { name: string }) => a.name === "codex")).toMatchObject({
      set_up: true,
      mcp: "same",
    });
    expect((await run(own, ["agent", "remove", "codex", "opencode"])).code).toBe(0);
    expect(existsSync(join(own, ".codex", "config.toml"))).toBe(false);
    untouched();
  });

  test("the home is in a folder git ignores, unless named", () => {
    const { HOME } = ownEnv({});
    expect(HOME).toStartWith(ROOT);
    const ignored = Bun.spawnSync(["git", "check-ignore", "-q", join(HOME!, "x")], { cwd: ROOT });
    expect(ignored.exitCode).toBe(0);
  });

  test("the program starts with every place it keeps things in that home", () => {
    const env = ownEnv({
      HOME: "/home/me",
      XDG_DATA_HOME: "/home/me/data",
      XDG_STATE_HOME: "/home/me/state",
      CODEX_HOME: "/home/me/codex",
      PAD_DB: "/home/me/pad.db",
      PAD_DEV_HOME: "/dev-home",
      PATH: "/bin",
      PAD_AUTHOR: "tester",
    });
    expect(env).toMatchObject({ PATH: "/bin", PAD_AUTHOR: "tester", HOME: "/dev-home" });
    expect(JSON.stringify(env)).not.toContain("/home/me");
  });

  test("--built, given first, runs the program it builds; anywhere else it is pad's to refuse", () => {
    expect(planOf(["--built", "agent", "list"])).toEqual({
      built: true,
      command: [join(ROOT, "dist", "pad"), "agent", "list"],
    });
    const source = [process.execPath, "--no-env-file", join(ROOT, "src", "cli.ts")];
    expect(planOf(["add", "--built"])).toEqual({
      built: false,
      command: [...source, "add", "--built"],
    });
  });
});
