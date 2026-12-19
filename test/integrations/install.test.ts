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

import { snapshot } from "@test/cli/support";
import { ROOT, spawnEnv, testServer, type TestServer } from "@test/support";

import { ADAPTERS } from "@/cli/agents/adapters";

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
  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  return { code: await proc.exited, stdout, stderr };
};

describe("bun run setup", () => {
  test("an unknown agent is refused, listing the known ones", async () => {
    const { code, stderr } = await setup(home(), ["--agent", "nope"]);
    expect(code).toBe(1);
    expect(stderr).toContain('No agent named "nope"');
    for (const { name } of ADAPTERS) expect(stderr).toContain(name);
  });

  test("a mistyped or retired flag is refused rather than ignored", async () => {
    for (const flag of ["--uninstal", "--no-service"]) {
      const { code, stderr } = await setup(home(), [flag, "--agent", "codex"]);
      expect(code).toBe(1);
      expect(stderr).toContain(flag);
      expect(stderr).toContain("Flags:");
    }
  });

  test("installing names its agents", async () => {
    const { code, stderr } = await setup(home(), []);
    expect(code).toBe(1);
    expect(stderr).toContain("--agent <name>");
  });

  test("a scope no app can be given is refused before anything is installed", async () => {
    const at = home();
    const { code, stderr } = await setup(at, [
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
    const { code, stderr } = await setup(at, ["--agent", "codex"]);
    expect([code, stderr]).toEqual([0, ""]);

    const config = Bun.TOML.parse(readFileSync(join(at, ".codex", "config.toml"), "utf8"));
    expect(config).toMatchObject({
      mcp_servers: { scratchpad: { args: [join(ROOT, "src/mcp.ts"), "--agent", "codex"] } },
    });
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
    expect(
      await uninstalled(
        join(ROOT, "dist", "pad"),
        `[Unit]\nDescription=Scratchpad API + PWA (local)\n\n[Service]\nWorkingDirectory=${ROOT}\n`,
      ),
    ).toEqual({
      pad: false,
      service: false,
      calls: expect.stringContaining("disable --now scratchpad.service"),
    });
    expect(await uninstalled("/opt/pad/pad", "[Unit]\nDescription=mine\n")).toEqual({
      pad: true,
      service: true,
      calls: "",
    });
  });
});
