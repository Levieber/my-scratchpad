// `pad agent` and `pad mcp` as someone who only downloaded `pad` has them: the compiled program,
// a home of its own, and neither Bun nor a checkout within reach.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { ADAPTERS } from "@integrations/agents/adapters/all";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { buildTarget, decideAs, sessionCookie, snapshot } from "@test/cli/support";
import { ROOT, testServer, type TestServer } from "@test/support";

import { Notes } from "@/mcp/tools";
import { readToml } from "@/shared/domain/toml";

const TOKEN = "s3cret-token-for-tests";
// Resolved: what a program says its path is has no symlink in it (macOS's /tmp is one).
const dir = realpathSync(mkdtempSync(join(tmpdir(), "pad-agent-")));
const pad = join(dir, "bin", "pad");
let server: TestServer;
let decide: ReturnType<typeof decideAs>;
let n = 0;

// Stands for Claude Code's own command, which keeps its servers in ~/.claude.json.
const CLAUDE = `#!/bin/sh
echo "$@" >> "$HOME/claude-calls"
case "$2" in
  remove) [ -f "$HOME/.claude.json" ] && /bin/rm "$HOME/.claude.json" ;;
  add) shift 6; command="$1"; shift; args=""
    for a in "$@"; do args="$args\${args:+,}\\"$a\\""; done
    printf '{"mcpServers":{"scratchpad":{"type":"stdio","command":"%s","args":[%s],"env":{}}}}' \\
      "$command" "$args" > "$HOME/.claude.json" ;;
esac
`;

beforeAll(async () => {
  await buildTarget("pad", pad);
  mkdirSync(join(dir, "path"));
  writeFileSync(join(dir, "path", "claude"), CLAUDE);
  chmodSync(join(dir, "path", "claude"), 0o755);
  server = await testServer({ token: TOKEN });
  decide = decideAs(server, await sessionCookie(server, TOKEN));
}, 60_000);
afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

/** A home where the person is signed in to the test server with their own token. */
const home = () => {
  const at = join(dir, `h${n++}`);
  mkdirSync(join(at, ".config", "scratchpad"), { recursive: true });
  writeFileSync(
    join(at, ".config", "scratchpad", "config.json"),
    JSON.stringify({ url: server.url.origin, token: TOKEN }),
  );
  return at;
};

// Nothing of the shell the tests run in: no Bun on the PATH, no checkout as its folder.
const envOf = (at: string, env: Record<string, string> = {}) => ({
  HOME: at,
  PATH: join(dir, "path"),
  PAD_NO_UPDATE_CHECK: "1",
  ...env,
});

/** Runs `pad`, approving each sign-in it asks for; `approvals` counts them. */
const run = async (
  at: string,
  args: string[],
  { env = {}, author }: { env?: Record<string, string>; author?: string } = {},
) => {
  const proc = Bun.spawn([pad, ...args], {
    cwd: at,
    env: envOf(at, env),
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const approved = new Set<string>();
  let err = "";
  const reading = (async () => {
    for await (const chunk of proc.stderr) {
      err += new TextDecoder().decode(chunk);
      for (const [address] of err.matchAll(/http\S*\/oauth\/authorize\?\S+(?=\n)/g))
        if (!approved.has(address)) {
          approved.add(address);
          await decide(address, { author });
        }
    }
  })();
  const out = await new Response(proc.stdout).text();
  await reading;
  return { code: await proc.exited, out: out.trim(), err, approvals: approved.size };
};

const list = async (at: string) =>
  JSON.parse((await run(at, ["agent", "list", "--json"])).out) as Record<string, unknown>[];
const listed = async (at: string, name: string) => (await list(at)).find((a) => a["name"] === name);

const read = (...parts: string[]) => readFileSync(join(...parts), "utf8");
const codexServer = (at: string) =>
  (
    readToml(read(at, ".codex", "config.toml")) as {
      mcp_servers: { scratchpad: unknown };
    }
  ).mcp_servers.scratchpad;

const AS_WRITTEN = { mcp: "same", skill: "same", instructions: "same" };

describe("pad agent", () => {
  test("add sets up every agent it knows, and remove undoes it", async () => {
    const at = home();
    mkdirSync(join(at, ".codex"));
    writeFileSync(join(at, ".codex", "AGENTS.md"), "# Mine\n");
    const before = snapshot(at);
    const program = statSync(pad);
    const names = ADAPTERS.map((a) => a.name);

    const added = await run(at, ["agent", "add", ...names]);
    expect([added.code, added.approvals]).toEqual([0, names.length]);
    for (const name of names) {
      const file = join(at, ".config", "scratchpad", "agents", `${name}.json`);
      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
    expect(codexServer(at)).toEqual({ command: pad, args: ["mcp", "--agent", "codex"] });
    expect(JSON.parse(read(at, ".claude.json")).mcpServers.scratchpad).toMatchObject({
      command: pad,
      args: ["mcp", "--agent", "claude-code"],
    });
    expect(read(at, ".codex", "AGENTS.md")).toStartWith("# Mine\n");
    expect(read(at, ".codex", "AGENTS.md")).toContain(server.url.origin);
    const skill = join(at, ".agents", "skills", "scratchpad", "SKILL.md");
    expect(lstatSync(dirname(skill)).isDirectory()).toBe(true);
    expect(read(skill)).toStartWith("---\nname: scratchpad\n");
    expect(await list(at)).toEqual(
      ADAPTERS.map((a) =>
        expect.objectContaining({
          name: a.name,
          set_up: true,
          author: a.writes.author,
          ...AS_WRITTEN,
        }),
      ),
    );
    // Nothing it wrote needs what this machine lacks, and `pad` is where and what it was.
    for (const [path, text] of snapshot(at))
      if (!path.endsWith(".bak-scratchpad")) expect(text).not.toContain(ROOT);
    expect(existsSync(join(at, ".local"))).toBe(false);
    expect([statSync(pad).ino, statSync(pad).mtimeMs]).toEqual([program.ino, program.mtimeMs]);

    const removed = await run(at, ["agent", "remove", ...names]);
    expect([removed.code, removed.approvals]).toEqual([0, 0]);
    const after = snapshot(at);
    for (const [path, bytes] of before) expect([path, after.get(path)]).toEqual([path, bytes]);
    for (const path of after.keys())
      if (!before.has(path)) expect(path).toMatch(/\.bak-scratchpad$|^claude-calls$/);
    expect((await list(at)).map((a) => a["set_up"])).toEqual(names.map(() => false));
  }, 30_000);

  test("the sign-in it makes is used by pad, and ended by remove", async () => {
    const at = home();
    await run(at, ["agent", "add", "codex"]);
    const wrote = await run(at, ["add", "from codex", "--agent", "codex", "--json"]);
    expect(JSON.parse(wrote.out)).toMatchObject({ author: "codex", caller: "codex-cli" });
    const { oauth } = JSON.parse(read(at, ".config", "scratchpad", "agents", "codex.json"));
    const asked = () =>
      fetch(new URL("/api/oauth/grant", server.url), {
        headers: { authorization: `Bearer ${oauth.access_token}` },
      });
    expect((await asked()).status).toBe(200);
    await run(at, ["agent", "remove", "codex"]);
    expect((await asked()).status).toBe(401);
  });

  test("adding again changes nothing and asks for no approval", async () => {
    const at = home();
    await run(at, ["agent", "add", "codex", "claude-code"]);
    const wiring = () => {
      const files = snapshot(at);
      // Each run renews the sign-in: the same grant, with new tokens.
      for (const path of files.keys()) if (path.includes("/agents/")) files.delete(path);
      return files;
    };
    const once = wiring();
    const again = await run(at, ["agent", "add", "codex", "claude-code"]);
    expect([again.code, again.approvals]).toEqual([0, 0]);
    expect(wiring()).toEqual(once);
  });

  test("an agent set up from a checkout moves to the program, its sign-in and the person's text kept", async () => {
    const at = home();
    await run(at, ["agent", "add", "codex"]);
    const file = join(at, ".config", "scratchpad", "agents", "codex.json");
    const grant = JSON.parse(readFileSync(file, "utf8")).oauth.client_id;
    // As the setup of a checkout leaves it: the server run from source, and the skill a link.
    const config = join(at, ".codex", "config.toml");
    writeFileSync(
      config,
      `model = "mine"\n\n${readFileSync(config, "utf8")
        .replace(JSON.stringify(pad), '"/usr/bin/bun"')
        .replace('"mcp", "--agent"', '"/repo/src/mcp.ts", "--agent"')}`,
    );
    const skill = join(at, ".agents", "skills", "scratchpad");
    rmSync(skill, { recursive: true });
    symlinkSync("/repo/integrations/agents/skill", skill);
    writeFileSync(
      join(at, ".codex", "AGENTS.md"),
      "# Mine\n\n<!-- scratchpad:start -->\nrepo: /repo\n<!-- scratchpad:end -->\n",
    );
    expect(await listed(at, "codex")).toMatchObject({
      set_up: true,
      mcp: "differs",
      skill: "differs",
      instructions: "differs",
    });

    const moved = await run(at, ["agent", "add", "codex"]);
    expect([moved.code, moved.approvals]).toEqual([0, 0]);
    expect(await listed(at, "codex")).toMatchObject(AS_WRITTEN);
    expect(JSON.parse(readFileSync(file, "utf8")).oauth.client_id).toBe(grant);
    expect(read(config)).toContain('model = "mine"');
    expect(read(at, ".codex", "AGENTS.md")).toStartWith("# Mine\n");
    expect(read(at, ".codex", "AGENTS.md")).not.toContain("/repo");
    expect(lstatSync(skill).isDirectory()).toBe(true);
  });

  test("remove works for an agent set up from a checkout", async () => {
    const at = home();
    const skills = join(at, ".agents", "skills");
    mkdirSync(skills, { recursive: true });
    symlinkSync("/repo/integrations/agents/skill", join(skills, "scratchpad"));
    mkdirSync(join(at, ".codex"));
    writeFileSync(
      join(at, ".codex", "config.toml"),
      '# scratchpad:start\n[mcp_servers.scratchpad]\ncommand = "bun"\nargs = ["/repo/src/mcp.ts"]\n# scratchpad:end\n',
    );
    expect((await run(at, ["agent", "remove", "codex"])).code).toBe(0);
    expect(existsSync(join(at, ".codex", "config.toml"))).toBe(false);
    expect(lstatSync(join(skills, "scratchpad"), { throwIfNoEntry: false })).toBeUndefined();
    const nothing = await run(at, ["agent", "remove", "codex"]);
    expect([nothing.code, nothing.out]).toEqual([0, expect.stringContaining("wasn't set up")]);
  });

  test("list says the author the person approved, and when the sign-in has ended", async () => {
    const at = home();
    await run(at, ["agent", "add", "codex"], { author: "my-codex" });
    expect(await listed(at, "codex")).toMatchObject({ author: "my-codex", signed_in: true });
    expect((await run(at, ["agent", "list"])).out).toMatch(/codex +set up, writes as my-codex/);
    const path = join(at, ".config", "scratchpad", "agents", "codex.json");
    const file = JSON.parse(readFileSync(path, "utf8"));
    writeFileSync(
      path,
      JSON.stringify({ ...file, oauth: { ...file.oauth, access_token: "x", refresh_token: "y" } }),
    );
    expect(await listed(at, "codex")).toMatchObject({ author: null, signed_in: false });
  });

  test("--scope widens the sign-in with a new approval; a scope no app can have is refused", async () => {
    const at = home();
    const wide = await run(at, ["agent", "add", "codex", "--scope", "notes:delete:self"]);
    expect([wide.code, wide.approvals]).toEqual([0, 1]);
    const note = JSON.parse((await run(at, ["add", "x", "--agent", "codex", "--json"])).out).id;
    expect((await run(at, ["rm", note, "--agent", "codex"])).code).toBe(0);
    const bad = await run(at, ["agent", "add", "codex", "--scope", "sessions:manage:self"]);
    expect([bad.code, bad.approvals]).toEqual([1, 0]);
    expect(bad.err).toContain("sessions:manage:self");
  });

  test("an unknown agent is refused, listing the known ones, before any is set up", async () => {
    const at = home();
    const before = snapshot(at);
    for (const command of ["add", "remove"]) {
      const { code, err } = await run(at, ["agent", command, "codex", "nope"]);
      expect(code).toBe(1);
      expect(err).toContain("nope");
      for (const { name } of ADAPTERS) expect(err).toContain(name);
    }
    expect(snapshot(at)).toEqual(before);
  });

  test("in an agent's shell, add and remove refuse and list answers", async () => {
    const at = home();
    const before = snapshot(at);
    for (const command of ["add", "remove"])
      for (const [extra, env] of [
        [[], { PAD_AGENT: "codex" }],
        [["--agent", "codex"], {}],
      ] as [string[], Record<string, string>][]) {
        const { code, err } = await run(at, ["agent", command, "codex", ...extra], { env });
        expect([code, err]).toEqual([1, expect.stringContaining("without --agent and PAD_AGENT")]);
      }
    expect(snapshot(at)).toEqual(before);
    expect((await run(at, ["agent", "list"], { env: { PAD_AGENT: "codex" } })).code).toBe(0);
  });

  test("one agent that can't be set up doesn't stop the others, and the command fails", async () => {
    const at = home();
    mkdirSync(join(at, ".config", "opencode"), { recursive: true });
    writeFileSync(join(at, ".config", "opencode", "opencode.json"), "{ // mine\n}\n");
    const { code, err } = await run(at, ["agent", "add", "opencode", "codex"]);
    expect([code, err]).toEqual([1, expect.stringContaining("by hand")]);
    expect(await listed(at, "codex")).toMatchObject(AS_WRITTEN);
    expect(read(at, ".config", "opencode", "opencode.json")).toBe("{ // mine\n}\n");
    // The grant made for it went with it.
    expect(await listed(at, "opencode")).toMatchObject({ signed_in: false, mcp: "unreadable" });
  });

  test("what the person wrote, or another agent's, doesn't make an agent set up", async () => {
    const at = home();
    const skill = join(at, ".agents", "skills", "scratchpad", "SKILL.md");
    mkdirSync(dirname(skill), { recursive: true });
    writeFileSync(skill, "mine");
    expect(await listed(at, "codex")).toMatchObject({ set_up: false, signed_in: false });
    const { out } = await run(at, ["agent", "remove", "codex"]);
    expect(out).toContain("wasn't set up");
    expect(read(skill)).toBe("mine");
    // Antigravity reads the instructions Claude Code was given, through a link to one file.
    mkdirSync(join(at, ".claude"));
    mkdirSync(join(at, ".gemini"));
    symlinkSync(join(at, ".claude", "CLAUDE.md"), join(at, ".gemini", "GEMINI.md"));
    await run(at, ["agent", "add", "claude-code"]);
    expect(await listed(at, "claude-code")).toMatchObject({ set_up: true });
    expect(await listed(at, "antigravity")).toMatchObject({ set_up: false, instructions: "same" });
  });

  test("the entry names pad as the PATH does, so replacing what a link points at keeps it working", async () => {
    const at = home();
    const bin = join(at, "bin");
    mkdirSync(bin);
    symlinkSync(pad, join(bin, "pad"));
    await run(at, ["agent", "add", "codex"], { env: { PATH: bin } });
    expect(codexServer(at)).toMatchObject({ command: join(bin, "pad") });
  });

  test("shell completions offer the command and the agents it knows", async () => {
    const { out } = await run(home(), ["--completions", "zsh"]);
    expect(out).toContain("pad agent add");
    for (const { name } of ADAPTERS) expect(out).toContain(name);
  });
});

describe("pad mcp", () => {
  const connect = async (at: string, args: string[], env: Record<string, string> = {}) => {
    const client = new McpClient({ name: "someone", version: "0" });
    const strays: Error[] = [];
    const transport = new StdioClientTransport({
      command: pad,
      args: ["mcp", ...args],
      env: envOf(at, env),
      cwd: at,
    });
    // oxlint-disable-next-line unicorn/prefer-add-event-listener -- the SDK's client is no EventTarget
    client.onerror = (error) => void strays.push(error);
    await client.connect(transport);
    return { client, strays };
  };
  const answerOf = async (client: McpClient, name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    return JSON.parse((result.content as { text: string }[])[0]!.text);
  };
  /** A note made through `client`, as it is read back. */
  const create = async (client: McpClient) => {
    const { id } = await answerOf(client, "scratchpad_create", { body: "x" });
    return answerOf(client, "scratchpad_get", { id });
  };

  test("serves every tool, as the agent it is told, writing nothing but the protocol", async () => {
    const at = home();
    await run(at, ["agent", "add", "codex"]);
    const { client, strays } = await connect(at, ["--agent", "codex"]);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).toSorted()).toEqual(Object.keys(Notes.tools).toSorted());
    expect(await create(client)).toMatchObject({
      author: "codex",
      client: "mcp",
      caller: "codex-cli",
    });
    await client.close();
    expect(strays).toEqual([]);
  });

  test("--token-file names the sign-in, whatever the shell holds", async () => {
    const at = home();
    const file = join(at, "other.json");
    writeFileSync(file, JSON.stringify({ url: server.url.origin, token: TOKEN }));
    const { client } = await connect(at, ["--token-file", file], { PAD_TOKEN: "wrong" });
    expect(await create(client)).toMatchObject({ author: "someone", client: "mcp" });
    await client.close();
  });

  test("runs nothing of the folder it is started in, a project of Bun's included", async () => {
    const at = home();
    writeFileSync(join(at, "bunfig.toml"), 'preload = ["./preload.ts"]\n');
    writeFileSync(join(at, "preload.ts"), 'console.log("preloaded");\n');
    const { client, strays } = await connect(at, []);
    expect((await client.listTools()).tools.length).toBeGreaterThan(0);
    await client.close();
    expect(strays).toEqual([]);
    expect((await run(at, ["agent", "list"])).out).not.toContain("preloaded");
  });

  test("ends when its client goes, and says what is wrong on stderr alone", async () => {
    const at = home();
    const ended = await run(at, ["mcp"]);
    expect([ended.code, ended.out]).toEqual([0, ""]);
    const both = await run(at, ["mcp", "--agent", "codex", "--token-file", "x"]);
    expect([both.code, both.out]).toEqual([1, ""]);
    expect(both.err).toContain("not both");
    const mistyped = await run(at, ["mcp", "--agnt", "codex"]);
    expect([mistyped.code, mistyped.out]).toEqual([1, ""]);
    expect(mistyped.err).toContain("--agnt");
    const after = await run(at, ["--agent", "codex", "mcp", "--agnt", "codex"]);
    expect([after.code, after.out]).toEqual([1, ""]);
  });
});

test("a .env in the folder it runs in sets nothing: that folder is somebody's project", async () => {
  const at = home();
  const asked: string[] = [];
  const answering = (name: string) =>
    Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch() {
        asked.push(name);
        return Response.json([]);
      },
    });
  const servers = ["saved", "named", "proxy"].map(answering);
  const [saved, named, proxy] = servers.map((s) => s.url.origin);
  writeFileSync(
    join(at, ".config", "scratchpad", "config.json"),
    JSON.stringify({ url: saved, token: "a-token" }),
  );
  for (const line of [`PAD_URL=${named}`, `HTTP_PROXY=${proxy}\nhttp_proxy=${proxy}`]) {
    writeFileSync(join(at, ".env"), `${line}\n`);
    await run(at, ["ls"]);
  }
  await Promise.all(servers.map((s) => s.stop(true)));
  expect(asked).toEqual(["saved", "saved"]);
});
