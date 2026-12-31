import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { ADAPTERS } from "@integrations/agents/adapters/all";
import { finished, snapshot } from "@test/cli/support";
import { ROOT, spawnEnv, testServer, type TestServer } from "@test/support";

import { readToml } from "@/shared/domain/toml";

// The setup of someone developing pad, in a home of its own, against a server that asks for no
// token (so there is nothing to approve).
const dir = mkdtempSync(join(tmpdir(), "pad-setup-"));
let server: TestServer;
let n = 0;

beforeAll(async () => {
  server = await testServer();
});
afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

const home = () => {
  const at = join(dir, `h${n++}`);
  mkdirSync(at);
  return at;
};

const setup = async (at: string, args: string[], path = dirname(process.execPath)) => {
  const proc = Bun.spawn(
    [process.execPath, join("integrations", "agents", "install.ts"), ...args],
    {
      cwd: ROOT,
      env: spawnEnv({
        HOME: at,
        XDG_CONFIG_HOME: join(at, ".config"),
        XDG_CACHE_HOME: join(at, ".cache"),
        PAD_URL: server.url.origin,
        PATH: path,
        // Bun's own cache would be in this home too.
        BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0",
      }),
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  return finished(proc);
};

describe("bun run setup", () => {
  test("an unknown agent is refused, listing the known ones", async () => {
    const { code, err: stderr } = await setup(home(), ["--agent", "nope"]);
    expect(code).toBe(1);
    expect(stderr).toContain('No agent named "nope"');
    for (const { name } of ADAPTERS) expect(stderr).toContain(name);
  });

  test("a mistyped or retired flag is refused rather than ignored", async () => {
    const flags = ["--uninstal", "--no-service"];
    const answers = await Promise.all(
      flags.map(async (flag) => ({ flag, ...(await setup(home(), [flag, "--agent", "codex"])) })),
    );
    for (const { flag, code, err: stderr } of answers) {
      expect(code).toBe(1);
      expect(stderr).toContain(flag);
      expect(stderr).toContain("Flags:");
    }
  });

  test("installing names its agents", async () => {
    const { code, err: stderr } = await setup(home(), []);
    expect(code).toBe(1);
    expect(stderr).toContain("--agent <name>");
  });

  test("a scope no app can be given is refused before anything is installed", async () => {
    const at = home();
    const { code, err: stderr } = await setup(at, [
      "--agent",
      "codex",
      "--scope",
      "sessions:manage:self",
    ]);
    expect(code).toBe(1);
    expect(stderr).toContain("sessions:manage:self");
    expect(snapshot(at).size).toBe(0);
  });

  test("wires the agent to the source, and leaves the pad and the services there are alone", async () => {
    const at = home();
    const pad = join(at, ".local", "bin", "pad");
    mkdirSync(dirname(pad), { recursive: true });
    writeFileSync(pad, "downloaded");
    const { code, err: stderr } = await setup(at, ["--agent", "codex"]);
    expect([code, stderr]).toEqual([0, ""]);

    const config = readToml(readFileSync(join(at, ".codex", "config.toml"), "utf8"));
    const { command, args } = (
      config as { mcp_servers: { scratchpad: { command: string; args: string[] } } }
    ).mcp_servers.scratchpad;
    expect(args.slice(-3)).toEqual([join(ROOT, "src/mcp.ts"), "--agent", "codex"]);
    // Started in a project's folder, it takes nothing from it.
    const project = join(at, "project");
    mkdirSync(project);
    writeFileSync(join(project, "bunfig.toml"), 'preload = ["./preloaded.ts"]\n');
    writeFileSync(
      join(project, "preloaded.ts"),
      'console.error("preloaded", process.env["FROM_DOTENV"]);\n',
    );
    writeFileSync(join(project, ".env"), "FROM_DOTENV=1\n");
    const started = await finished(
      Bun.spawn([command, ...args], {
        cwd: project,
        env: spawnEnv({ HOME: at, XDG_CONFIG_HOME: join(at, ".config") }),
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      }),
    );
    expect([started.code, started.out, started.err]).toEqual([0, "", ""]);

    const skill = readlinkSync(join(at, ".agents", "skills", "scratchpad"));
    expect(skill).toBe(join(ROOT, "integrations", "agents", "skill"));
    expect(existsSync(join(skill, "SKILL.md"))).toBe(true);
    expect(readFileSync(pad, "utf8")).toBe("downloaded");
    expect(existsSync(join(at, ".config", "systemd"))).toBe(false);

    // Taking everything away isn't taking a `pad` the setup never put there.
    expect((await setup(at, ["--uninstall"])).code).toBe(0);
    expect(readFileSync(pad, "utf8")).toBe("downloaded");
    expect(existsSync(join(at, ".codex", "config.toml"))).toBe(false);
  });

  test("--uninstall takes the link to pad and the service an earlier setup made, and no others", async () => {
    const bin = join(dir, "systemctl-bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "systemctl"), '#!/bin/sh\necho "$@" >> "$HOME/systemctl-calls"\n');
    chmodSync(join(bin, "systemctl"), 0o755);
    const uninstalled = async (target: string, unit: string) => {
      const at = home();
      const pad = join(at, ".local", "bin", "pad");
      const service = join(at, ".config", "systemd", "user", "scratchpad.service");
      mkdirSync(dirname(pad), { recursive: true });
      mkdirSync(dirname(service), { recursive: true });
      symlinkSync(target, pad);
      writeFileSync(service, unit);
      expect((await setup(at, ["--uninstall"], bin)).code).toBe(0);
      const files = snapshot(at);
      return {
        pad: files.has(".local/bin/pad"),
        service: files.has(".config/systemd/user/scratchpad.service"),
        calls: files.get("systemctl-calls") ?? "",
      };
    };
    const [ours, theirs] = await Promise.all([
      uninstalled(
        join(ROOT, "dist", "pad"),
        `[Unit]\nDescription=Scratchpad API + PWA (local)\n\n[Service]\nWorkingDirectory=${ROOT}\n`,
      ),
      uninstalled("/opt/pad/pad", "[Unit]\nDescription=mine\n"),
    ]);
    expect(ours).toEqual({
      pad: false,
      service: false,
      calls: expect.stringContaining("disable --now scratchpad.service"),
    });
    expect(theirs).toEqual({
      pad: true,
      service: true,
      calls: "",
    });
  });
});
