#!/usr/bin/env bun
// What the release workflow runs on each system before a release is published, on the binary it
// built: `bun scripts/smoke-release.ts <path to pad> <version>`. It says the release's version, then
// adds, reads and lists a note on a `pad serve` of its own, and has `pad mcp` list its tools, so a
// binary that starts but can't do its job (a missing file, a broken runtime on that system) stops the release.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [pad, version] = process.argv.slice(2);
if (!pad || !version) {
  console.error("usage: bun scripts/smoke-release.ts <pad> <version>");
  process.exit(2);
}

const dir = mkdtempSync(join(tmpdir(), "pad-smoke-"));
const port = 20000 + Math.floor(Math.random() * 20000);
const url = `http://127.0.0.1:${port}`;
const setupToken = crypto.randomUUID();
const env: Record<string, string | undefined> = {
  ...process.env,
  PAD_URL: url,
  PAD_PORT: String(port),
  PAD_DB: join(dir, "pad.db"),
  PAD_SETUP_TOKEN: setupToken,
  PAD_NO_UPDATE_CHECK: "1",
  XDG_CONFIG_HOME: dir,
  XDG_DATA_HOME: dir,
};
// The sign-ins of the shell this runs in, an agent's included.
for (const name of ["PAD_TOKEN", "PAD_TOKEN_FILE", "PAD_AGENT"]) delete env[name];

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

  const setup = await fetch(`${url}/api/auth/setup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      setup_token: setupToken,
      username: "smoke",
      password: "smoke-long-password",
    }),
  });
  if (!setup.ok) throw new Error(`setup failed: ${setup.status} ${await setup.text()}`);
  const cookie = setup.headers.getSetCookie()[0]!.split(";")[0]!;
  const patRes = await fetch(`${url}/api/tokens`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin: url },
    body: JSON.stringify({
      name: "smoke",
      scopes: ["notes:read:self", "notes:write:self"],
      expires_in: "1h",
    }),
  });
  if (!patRes.ok) throw new Error(`token create failed: ${patRes.status} ${await patRes.text()}`);
  env["PAD_TOKEN"] = ((await patRes.json()) as { token: string }).token;

  const added = JSON.parse(run(["add", "# Smoke test\nwritten by the release workflow", "--json"]));
  const shown = run(["show", added.id, "--body"]);
  check("add, then show", shown.includes("written by the release workflow"), shown);
  const listed = run(["ls"]);
  check("ls lists it", listed.includes("Smoke test"), listed);

  const mcp = new Client({ name: "smoke", version: version });
  const strays: string[] = [];
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- the SDK's client is no EventTarget
  mcp.onerror = (error) => void strays.push(error.message);
  const set = Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined);
  await mcp.connect(
    new StdioClientTransport({ command: pad, args: ["mcp"], env: Object.fromEntries(set) }),
  );
  const tools = (await mcp.listTools()).tools.map((t) => t.name);
  await mcp.close();
  check("mcp lists its tools", tools.includes("scratchpad_search"), tools);
  check("mcp writes only the protocol on stdout", strays.length === 0, strays);
} finally {
  server.kill();
  await server.exited;
  rmSync(dir, { recursive: true, force: true });
}
