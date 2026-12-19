import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { ADAPTERS } from "@integrations/agents/adapters";
import { ROOT } from "@test/support";

// The arguments are checked before anything is built or installed.
const setup = async (...args: string[]) => {
  const proc = Bun.spawn(["bun", join(ROOT, "integrations", "agents", "install.ts"), ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  return { code: await proc.exited, stderr: await new Response(proc.stderr).text() };
};

describe("bun run setup", () => {
  test.concurrent("an unknown agent is refused, listing the known ones", async () => {
    const { code, stderr } = await setup("--agent", "nope", "--no-service");
    expect(code).toBe(1);
    expect(stderr).toContain('No agent named "nope"');
    for (const { name } of ADAPTERS) expect(stderr).toContain(name);
  });

  test.concurrent("a mistyped flag is refused rather than ignored", async () => {
    const { code, stderr } = await setup("--uninstal", "--agent", "codex");
    expect(code).toBe(1);
    expect(stderr).toContain("--uninstal");
    expect(stderr).toContain("Flags:");
  });

  test.concurrent("installing names its agents", async () => {
    const { code, stderr } = await setup("--no-service");
    expect(code).toBe(1);
    expect(stderr).toContain("--agent <name>");
  });

  test.concurrent("a scope no app can be given is refused before anything is installed", async () => {
    const { code, stderr } = await setup(
      "--agent",
      "codex",
      "--scope",
      "sessions:manage:self",
      "--no-service",
    );
    expect(code).toBe(1);
    expect(stderr).toContain("sessions:manage:self");
  });

  test("ships claude-code, codex, opencode and antigravity", () => {
    expect(ADAPTERS.map((a) => a.name)).toEqual([
      "claude-code",
      "codex",
      "opencode",
      "antigravity",
    ]);
  });
});
