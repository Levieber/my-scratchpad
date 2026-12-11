#!/usr/bin/env bun
// What the release workflow runs on each system before a release is published, on the binary it
// built: `bun scripts/smoke-release.ts <path to pad> <version>`. It says the release's version, then
// adds, reads and lists a note on a `pad serve` of its own, so a binary that starts but can't do
// its job (a missing file, a broken runtime on that system) stops the release.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [pad, version] = process.argv.slice(2);
if (!pad || !version) {
  console.error("usage: bun scripts/smoke-release.ts <pad> <version>");
  process.exit(2);
}

const dir = mkdtempSync(join(tmpdir(), "pad-smoke-"));
const port = 20000 + Math.floor(Math.random() * 20000);
const url = `http://127.0.0.1:${port}`;
const env: Record<string, string | undefined> = {
  ...process.env,
  PAD_URL: url,
  PAD_PORT: String(port),
  PAD_DB: join(dir, "pad.db"),
  PAD_NO_UPDATE_CHECK: "1",
  XDG_CONFIG_HOME: dir,
  XDG_DATA_HOME: dir,
};
delete env["PAD_TOKEN"];

const run = (args: string[]) => {
  const done = Bun.spawnSync([pad, ...args], { env, stderr: "pipe" });
  if (!done.success) throw new Error(`pad ${args.join(" ")}: ${done.stderr.toString()}`);
  return done.stdout.toString().trim();
};
const check = (what: string, ok: boolean, got: unknown) => {
  if (!ok) throw new Error(`${what}: got ${JSON.stringify(got)}`);
  console.log(`ok  ${what}`);
};

const server = Bun.spawn([pad, "serve"], { env, stdout: "ignore", stderr: "inherit" });
try {
  const said = run(["--version"]);
  check(`--version says ${version}`, said === `pad v${version}`, said);

  for (let i = 0; i < 300; i++) {
    const up = await fetch(`${url}/api/health`).then(
      (r) => r.ok,
      () => false,
    );
    if (up) break;
    if (i === 299) throw new Error("pad serve didn't come up");
    await Bun.sleep(100);
  }

  const added = JSON.parse(run(["add", "# Smoke test\nwritten by the release workflow", "--json"]));
  const shown = run(["show", added.id, "--body"]);
  check("add, then show", shown.includes("written by the release workflow"), shown);
  const listed = run(["ls"]);
  check("ls lists it", listed.includes("Smoke test"), listed);
} finally {
  server.kill();
  await server.exited;
  rmSync(dir, { recursive: true, force: true });
}
