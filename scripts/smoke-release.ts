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
const setupToken = crypto.randomUUID();
const env: Record<string, string | undefined> = {
  ...process.env,
  PAD_DB: join(dir, "pad.db"),
  PAD_SETUP_TOKEN: setupToken,
  PAD_NO_UPDATE_CHECK: "1",
  XDG_CONFIG_HOME: dir,
  XDG_DATA_HOME: dir,
};
// The sign-ins of the shell this runs in, an agent's included.
for (const name of ["PAD_TOKEN", "PAD_TOKEN_FILE", "PAD_AGENT"]) delete env[name];

const STARTUP_TIMEOUT_MS = 25_000;
const START_ATTEMPTS = 5;

const pickFreePort = async () => {
  const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const port = probe.port!;
  await probe.stop(true);
  return port;
};

const run = (args: string[]) => {
  const done = Bun.spawnSync([pad, ...args], { env, stderr: "pipe" });
  if (!done.success) throw new Error(`pad ${args.join(" ")}: ${done.stderr.toString()}`);
  return done.stdout.toString().trim();
};
const check = (what: string, ok: boolean, got: unknown) => {
  if (!ok) throw new Error(`${what}: got ${JSON.stringify(got)}`);
  console.log(`ok  ${what}`);
};

/** Start `pad serve` on a free port, waiting for its own listen line (or failing fast with its log). */
const startServer = async () => {
  for (let attempt = 1; attempt <= START_ATTEMPTS; attempt++) {
    const port = await pickFreePort();
    const url = `http://127.0.0.1:${port}`;
    env["PAD_URL"] = url;
    env["PAD_PORT"] = String(port);

    const server = Bun.spawn([pad, "serve"], { env, stdout: "pipe", stderr: "pipe" });
    let output = "";
    let markReady: (() => void) | undefined;
    let isReady = false;
    const ready = new Promise<void>((resolve) => {
      markReady = resolve;
    });
    const drain = (stream: ReadableStream<Uint8Array>) =>
      (async () => {
        const reader = stream.getReader();
        const decoder = new TextDecoder();
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            output += decoder.decode(value, { stream: true });
            if (!isReady && output.includes("scratchpad listening on")) {
              isReady = true;
              markReady?.();
            }
          }
        } catch {
          // Process exited or stream closed.
        }
      })();
    // Keep draining both streams after startup so a full pipe never stalls `pad serve`.
    const outDone = drain(server.stdout);
    const errDone = drain(server.stderr);

    let timerId: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timerId = setTimeout(() => resolve("timeout"), STARTUP_TIMEOUT_MS);
    });
    const outcome = await Promise.race([
      ready.then(() => "ready" as const),
      server.exited.then((code) => ({ kind: "exited" as const, code })),
      timeout,
    ]);
    clearTimeout(timerId);

    if (outcome === "ready") {
      return { server, url, output: () => output };
    }
    if (outcome === "timeout") {
      server.kill();
      await server.exited;
      await Promise.all([outDone, errDone]);
      throw new Error(`pad serve didn't come up in time:\n${output.trim() || "(no output)"}`);
    }
    await Promise.all([outDone, errDone]);
    // Retry only the narrow race where another process claimed the port after probe.stop().
    if (attempt < START_ATTEMPTS && /in use|EADDRINUSE/i.test(output)) continue;
    throw new Error(
      `pad serve exited with code ${outcome.code}:\n${output.trim() || "(no output)"}`,
    );
  }
  throw new Error("pad serve couldn't bind a free port");
};

let server: Bun.Subprocess | undefined;
try {
  const said = run(["--version"]);
  check(`--version says ${version}`, said === `pad v${version}`, said);

  const started = await startServer();
  server = started.server;
  const { url } = started;

  const healthDeadline = Date.now() + 5_000;
  while (true) {
    if (server.exitCode !== null) {
      throw new Error(
        `pad serve exited with code ${server.exitCode}:\n${started.output().trim() || "(no output)"}`,
      );
    }
    const up = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1_000) }).then(
      (r) => r.ok,
      () => false,
    );
    if (up) break;
    if (Date.now() >= healthDeadline) {
      throw new Error(
        `pad serve didn't answer /api/health:\n${started.output().trim() || "(no output)"}`,
      );
    }
    await Bun.sleep(50);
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
  if (server) {
    server.kill();
    await server.exited;
  }
  rmSync(dir, { recursive: true, force: true });
}
