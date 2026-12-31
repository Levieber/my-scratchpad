// `pad login`: signing in through the browser (a loopback redirect with PKCE), keeping the sign-in
// alive from its refresh token, and the token that is still given on stdin.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { decideAs, finished, sessionCookie } from "@test/cli/support";
import { ROOT, spawnEnv, testServer, type TestServer } from "@test/support";

const TOKEN = "s3cret-token-for-tests";
let server: TestServer;
let cookie: string;
const dir = mkdtempSync(join(tmpdir(), "pad-login-"));
let n = 0;

beforeAll(async () => {
  server = await testServer({ token: TOKEN });
  cookie = await sessionCookie(server, TOKEN);
});
afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

/** A config folder of its own, so each test signs in from nothing. */
const home = () => mkdtempSync(join(dir, `h${n++}-`));
const configOf = (xdg: string) => join(xdg, "scratchpad", "config.json");

const spawnPad = (args: string[], xdg: string, stdin = "", env: Record<string, string> = {}) =>
  Bun.spawn([process.execPath, "src/cli.ts", ...args], {
    cwd: ROOT,
    stdin: new Blob([stdin]),
    // No browser to open: the address printed is how a test plays the person.
    env: spawnEnv({
      PAD_URL: "",
      PAD_TOKEN: "",
      XDG_CONFIG_HOME: xdg,
      PATH: dirname(process.execPath),
      ...env,
    }),
    stdout: "pipe",
    stderr: "pipe",
  });

const run = async (args: string[], xdg: string, stdin = "", env: Record<string, string> = {}) => {
  return finished(spawnPad(args, xdg, stdin, env));
};

/**
 * The address `pad login` asks the person to open, read from what it prints as it waits, and the
 * whole of what it printed once it is done.
 */
const watch = (proc: ReturnType<typeof spawnPad>) => {
  const { promise: address, resolve } = Promise.withResolvers<string>();
  const all = (async () => {
    let seen = "";
    for await (const chunk of proc.stderr) {
      seen += new TextDecoder().decode(chunk);
      const found = /(http\S*\/oauth\/authorize\?\S+)/.exec(seen);
      if (found) resolve(found[1]);
    }
    return seen;
  })();
  return { address, all };
};

const login = async (xdg: string, decision: "allow" | "deny" = "allow") => {
  const proc = spawnPad(["login", server.url.origin], xdg);
  const stderr = watch(proc);
  const address = await stderr.address;
  const shown = await decideAs(server, cookie)(address, { decision });
  expect(await shown.text()).toContain("You can close this tab");
  const [err, out] = await Promise.all([stderr.all, new Response(proc.stdout).text()]);
  return { code: await proc.exited, address, shown, err, out };
};

const oauthOf = (xdg: string) => JSON.parse(readFileSync(configOf(xdg), "utf8")).oauth;

describe("pad login", () => {
  test("signs in through the browser, and keeps no token in the file but its own", async () => {
    const xdg = home();
    const { code, out, address, shown } = await login(xdg);
    expect(code).toBe(0);
    expect(out).toContain("signed in with your browser");
    expect(shown.status).toBe(200);
    const params = new URL(address).searchParams;
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("redirect_uri")).toStartWith("http://127.0.0.1:");
    // It is the person at the keyboard: the consent screen starts from that.
    expect(params.get("pad_author")).toBe("human");
    expect(params.get("pad_clients")).toBeNull();
    // The access token is an OAuth token, never the server's.
    const file = JSON.parse(readFileSync(configOf(xdg), "utf8"));
    expect(file.token).toBeUndefined();
    expect(JSON.stringify(file)).not.toContain(TOKEN);
    expect(file.oauth.access_token).toStartWith("padat_");
    const status = await run(["status", "--json"], xdg);
    expect(JSON.parse(status.out)).toMatchObject({ auth: "browser", reachable: true });
  });

  test("the sign-in works for the API, as the app and never as the person's token", async () => {
    const xdg = home();
    await login(xdg);
    const made = await run(["new", "--title", "from pad login", "--json"], xdg);
    expect(made.code).toBe(0);
    expect(JSON.parse(made.out)).toMatchObject({ author: "pad", client: "pad", caller: null });
  });

  test("denying in the browser fails, and writes nothing", async () => {
    const xdg = home();
    const { code, err } = await login(xdg, "deny");
    expect(code).not.toBe(0);
    expect(err).toContain("denied");
    expect(existsSync(configOf(xdg))).toBe(false);
  });

  test("a positional token is no longer taken", async () => {
    const xdg = home();
    const { code } = await run(["login", server.url.origin, TOKEN], xdg);
    expect(code).not.toBe(0);
    expect(existsSync(configOf(xdg))).toBe(false);
  });

  test("--token-stdin signs in with a token read from stdin", async () => {
    const xdg = home();
    const { code, out } = await run(
      ["login", server.url.origin, "--token-stdin"],
      xdg,
      `${TOKEN}\n`,
    );
    expect([code, out]).toEqual([0, expect.stringContaining("Now using")]);
    expect(JSON.parse(readFileSync(configOf(xdg), "utf8")).token).toBe(TOKEN);
    expect((await run(["ls", "--json"], xdg)).code).toBe(0);
  });

  test("--token-stdin refuses a wrong token, writing nothing", async () => {
    const xdg = home();
    const { code, err } = await run(["login", server.url.origin, "--token-stdin"], xdg, "wrong");
    expect(code).not.toBe(0);
    expect(err).toContain("rejected");
    expect(existsSync(configOf(xdg))).toBe(false);
  });

  test("PAD_TOKEN still wins over a login", async () => {
    const xdg = home();
    await login(xdg);
    const status = await run(["status", "--json"], xdg, "", { PAD_TOKEN: TOKEN });
    expect(JSON.parse(status.out)).toMatchObject({ auth: "token" });
  });
});

describe("an agent's own sign-in", () => {
  const agent = async () => {
    const xdg = home();
    await login(xdg);
    const { url, oauth } = JSON.parse(readFileSync(configOf(xdg), "utf8"));
    const path = join(xdg, "scratchpad", "agents", "codex.json");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ url, oauth, author: "codex", caller: "codex-cli" }));
    return { xdg, path };
  };

  test("--agent, before or after the command, and PAD_AGENT choose it", async () => {
    const { xdg, path } = await agent();
    const ways: [string[], Record<string, string>][] = [
      [["--agent", "codex", "status", "--json"], {}],
      [["status", "--agent", "codex", "--json"], {}],
      [["status", "--json"], { PAD_AGENT: "codex" }],
    ];
    for (const [args, env] of ways)
      expect(JSON.parse((await run(args, xdg, "", env)).out)).toMatchObject({
        agent: "codex",
        author: "codex",
        caller: "codex-cli",
        config: path,
        reachable: true,
      });
    expect(JSON.parse((await run(["status", "--json"], xdg)).out)).toMatchObject({
      agent: null,
      author: "human",
    });
  }, 30_000);

  test("without one, nothing is asked as anybody else", async () => {
    const { xdg } = await agent();
    const [byFlag, byEnv, badName] = await Promise.all([
      run(["ls", "--agent", "opencode"], xdg),
      run(["ls"], xdg, "", { PAD_AGENT: "opencode", PAD_TOKEN: TOKEN }),
      run(["ls", "--agent", "../config"], xdg),
    ]);
    for (const { code, err } of [byFlag, byEnv])
      expect([code, err]).toEqual([1, expect.stringContaining("pad agent add opencode")]);
    expect([badName.code !== 0, badName.err]).toEqual([
      true,
      expect.stringContaining("not an agent name"),
    ]);
  });

  test("PAD_URL naming another server is refused, and nothing is sent to either", async () => {
    const { xdg, path } = await agent();
    const other = "https://rehearsal.example";
    const add = async (env: Record<string, string>) =>
      run(["add", "Meant for the rehearsal"], xdg, "", env);
    const refused = [1, expect.stringMatching(/PAD_URL.*rehearsal\.example.*env -u PAD_AGENT/s)];
    const byAgent = await add({ PAD_AGENT: "codex", PAD_URL: other });
    expect([byAgent.code, byAgent.err]).toEqual(refused);
    const byFile = await add({ PAD_TOKEN_FILE: path, PAD_URL: other });
    expect([byFile.code, byFile.err]).toEqual([
      1,
      expect.stringContaining("env -u PAD_TOKEN_FILE"),
    ]);
    const status = await run(["status"], xdg, "", { PAD_AGENT: "codex", PAD_URL: other });
    expect(status.out).toMatch(/not asked.*PAD_URL names another server/s);
    // The same one, however it ends, is no conflict.
    const same = await add({ PAD_AGENT: "codex", PAD_URL: `${server.url.origin}/` });
    expect([same.code, same.err]).toEqual([0, ""]);
    const listed = await run(["ls", "rehearsal", "--json"], xdg, "", { PAD_AGENT: "codex" });
    expect(JSON.parse(listed.out)).toHaveLength(1);
  }, 30_000);

  test("pad login and pad logout leave it alone", async () => {
    const { xdg, path } = await agent();
    const before = readFileSync(path, "utf8");
    const answers = await Promise.all([
      run(["login", server.url.origin], xdg, "", { PAD_AGENT: "codex" }),
      run(["logout"], xdg, "", { PAD_AGENT: "codex" }),
    ]);
    for (const { code, err } of answers)
      expect([code, err]).toEqual([1, expect.stringContaining("your own sign-in")]);
    expect(readFileSync(path, "utf8")).toBe(before);
  });
});

describe("keeping the sign-in alive", () => {
  test("an access token the server no longer takes is replaced from the refresh token", async () => {
    const xdg = home();
    await login(xdg);
    const before = oauthOf(xdg);
    // As if the hour passed: the server no longer knows this access token.
    const file = JSON.parse(readFileSync(configOf(xdg), "utf8"));
    file.oauth.access_token = "padat_expired";
    writeFileSync(configOf(xdg), JSON.stringify(file));
    const listed = await run(["ls", "--json"], xdg);
    expect(listed.code).toBe(0);
    const after = oauthOf(xdg);
    expect(after.refresh_token).not.toBe(before.refresh_token);
    expect(after.access_token).not.toBe("padat_expired");
  });

  test("two pads refreshing at once spend the refresh token once, and both succeed", async () => {
    const xdg = home();
    await login(xdg);
    const file = JSON.parse(readFileSync(configOf(xdg), "utf8"));
    file.oauth.access_token = "padat_expired";
    writeFileSync(configOf(xdg), JSON.stringify(file));
    const results = await Promise.all(Array.from({ length: 4 }, () => run(["ls", "--json"], xdg)));
    expect(results.map((r) => r.code)).toEqual([0, 0, 0, 0]);
    // The grant is alive: a replayed refresh token would have ended it.
    const live = await fetch(new URL("/api/notes", server.url), {
      headers: { authorization: `Bearer ${oauthOf(xdg).access_token}` },
    });
    expect(live.status).toBe(200);
  });

  test("a sign-in the person ended in Settings says to log in again", async () => {
    const xdg = home();
    await login(xdg);
    const grants = (await (
      await fetch(new URL("/api/oauth/grants", server.url), { headers: { cookie } })
    ).json()) as { id: string; name: string }[];
    for (const g of grants.filter((grant) => grant.name === "pad"))
      await fetch(new URL(`/api/oauth/grants/${g.id}`, server.url), {
        method: "DELETE",
        headers: { cookie, origin: server.url.origin },
      });
    const listed = await run(["ls"], xdg);
    expect(listed.code).not.toBe(0);
    expect(listed.err).toContain("pad login");
  });

  test("signing in again ends the sign-in it replaces", async () => {
    const xdg = home();
    await login(xdg);
    const { access_token } = oauthOf(xdg);
    await login(xdg);
    const old = await fetch(new URL("/api/notes", server.url), {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(old.status).toBe(401);
    expect((await run(["ls", "--json"], xdg)).code).toBe(0);
  });

  test("logout ends the grant at the server and removes the file", async () => {
    const xdg = home();
    await login(xdg);
    const { access_token } = oauthOf(xdg);
    expect((await run(["logout"], xdg)).code).toBe(0);
    expect(existsSync(configOf(xdg))).toBe(false);
    const res = await fetch(new URL("/api/notes", server.url), {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(res.status).toBe(401);
  });
});
