#!/usr/bin/env bun
// `bun run rehearse`: a server to try a risky change on, apart from everyone's real notes whatever
// the terminal is set to.
//
//   bun run rehearse [--from <ref>]            start it, on that version of the code or on this one
//   bun run rehearse on <ref>|branch           go on with the same data on another version; `branch`
//                                              is this checkout as it is now
//   bun run rehearse pad [--as member] <args>  this checkout's `pad`, on that server alone
//   bun run rehearse stop                      end it, from another terminal
//
// The first one stays until it is ended, and then deletes everything. All of it is in one folder,
// and the programs it starts are given their settings one by one, never the terminal's.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { REPOSITORY } from "@scripts/data-file";
import { pickFreePort } from "@scripts/free-port";
import { localBucket } from "@scripts/local-bucket";

import { filePath } from "@/modules/files/domain/files";
import { LINK_HEADER } from "@/shared/domain/pages";

const USAGE = `Usage:
  bun run rehearse [--from <ref>]
  bun run rehearse on <ref>|branch
  bun run rehearse pad [--as admin|member] <pad's arguments>
  bun run rehearse stop`;

const ACCOUNTS = ["admin", "member"] as const;
type Account = (typeof ACCOUNTS)[number];
const isAccount = (name: string | undefined): name is Account =>
  (ACCOUNTS as readonly (string | undefined)[]).includes(name);

export type Asked =
  | { kind: "start"; from: string | undefined }
  | { kind: "on"; ref: string }
  | { kind: "pad"; as: Account; args: string[] }
  | { kind: "stop" };

/** What the arguments ask for; undefined when they make no sense. */
export function askedFor(args: readonly string[]): Asked | undefined {
  const [first, second, ...rest] = args;
  if (first === undefined) return { kind: "start", from: undefined };
  if (first === "pad") {
    if (second !== "--as") return { kind: "pad", as: "admin", args: args.slice(1) };
    const [as, ...given] = rest;
    return isAccount(as) ? { kind: "pad", as, args: given } : undefined;
  }
  if (first === "stop") return args.length === 1 ? { kind: "stop" } : undefined;
  if (args.length !== 2 || !second) return undefined;
  if (first === "--from") return { kind: "start", from: second };
  return first === "on" ? { kind: "on", ref: second } : undefined;
}

// What a program needs of the machine. A list of what to keep, since one of what to drop would let
// through the setting nobody thought of.
const KEPT = ["PATH", "TERM", "LANG", "TMPDIR", "TEMP", "TMP", "SYSTEMROOT"];

/** The environment of what is started here: a home of its own, and `set`. */
export const bareEnv = (
  env: Record<string, string | undefined>,
  home: string,
  set: Record<string, string> = {},
): Record<string, string | undefined> => ({
  ...Object.fromEntries(KEPT.map((name) => [name, env[name]])),
  HOME: home,
  USERPROFILE: home,
  // The daily look for a release asks GitHub.
  PAD_NO_UPDATE_CHECK: "1",
  ...set,
});

const HOME = resolve(process.env["PAD_REHEARSAL_HOME"] || join(REPOSITORY, ".rehearsal"));
const STATE = join(HOME, "state.json");
const homeOf = (who: Account | "server") => join(HOME, "homes", who);

/** How the other commands find the rehearsal that is running. */
type State = {
  url: string;
  control: string;
  secret: string;
  /** Once the accounts are made. */
  tokens?: Record<Account, string>;
};

const ENDS_WITH_THIS = fileURLToPath(import.meta.resolve("./end-with-parent.ts"));

/** Tells the running rehearsal to do something, and gives its answer; undefined when none runs. */
async function tell(action: string): Promise<string | undefined> {
  if (!existsSync(STATE)) return undefined;
  const { control, secret } = JSON.parse(readFileSync(STATE, "utf8")) as State;
  const res = await fetch(new URL(action, control), {
    method: "POST",
    headers: { authorization: secret },
  }).catch(() => undefined);
  if (!res) return undefined;
  const text = await res.text();
  if (!res.ok) throw new Error(text);
  return text;
}

const run = (command: string[], cwd: string) => {
  const { success, stdout, stderr } = Bun.spawnSync(command, { cwd, stdin: "ignore" });
  if (!success) throw new Error(`${command.join(" ")}: ${stderr.toString().trim()}`);
  return stdout;
};

/** The folder with `ref`'s code, ready to run, and what to call it. */
function versionOf(ref: string) {
  if (ref === "branch") return { folder: REPOSITORY, name: "this checkout" };
  const commit = run(
    ["git", "rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`],
    REPOSITORY,
  )
    .toString()
    .trim();
  const folder = join(HOME, "code", commit);
  if (!existsSync(join(folder, "node_modules"))) {
    mkdirSync(folder, { recursive: true });
    // A copy and not a worktree: git would remember one that an interrupted rehearsal left.
    const tar = join(HOME, "code.tar");
    run(["git", "archive", `--output=${tar}`, commit], REPOSITORY);
    run(["tar", "-xf", tar, "-C", folder], REPOSITORY);
    run([process.execPath, "install", "--frozen-lockfile", "--ignore-scripts"], folder);
  }
  return { folder, name: `${ref} (${commit.slice(0, 8)})` };
}

/** Starts and stops the server on one address, database and bucket, whatever the version. */
function serverAt(port: number, settings: Record<string, string>) {
  const url = `http://127.0.0.1:${port}`;
  let running: Bun.Subprocess | undefined;
  let over = false;
  const stop = async () => {
    running?.kill();
    await running?.exited;
  };
  const start = async (ref: string) => {
    const { folder, name } = versionOf(ref);
    await stop();
    if (over) throw new Error("the rehearsal is over");
    const server = Bun.spawn(
      [process.execPath, "--no-env-file", "--preload", ENDS_WITH_THIS, "src/services.ts"],
      {
        cwd: folder,
        env: bareEnv(process.env, homeOf("server"), {
          PAD_HOST: "127.0.0.1",
          PAD_PORT: String(port),
          PAD_DB: join(HOME, "pad.db"),
          ...settings,
        }),
        stdin: "ignore",
        stdout: "inherit",
        stderr: "inherit",
      },
    );
    running = server;
    while (server.exitCode === null && server.signalCode === null) {
      const up = await fetch(`${url}/api/health`).catch(() => undefined);
      if (up?.ok) return name;
      await Bun.sleep(50);
    }
    throw new Error(`the server didn't start on ${name}: its log says why. The data is kept`);
  };
  /** Stops it for good: a start under way when the rehearsal ends must not outlive it. */
  const end = () => {
    over = true;
    return stop();
  };
  return { url, start, end };
}

type Call = (
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<Response>;

const callOn =
  (url: string, held: Record<string, string> = {}): Call =>
  async (method, path, body, headers = {}) => {
    const raw = body instanceof Uint8Array;
    const res = await fetch(new URL(path, url), {
      method,
      headers: { ...(!raw && { "content-type": "application/json" }), ...held, ...headers },
      ...(body !== undefined && { body: raw ? (body as BodyInit) : JSON.stringify(body) }),
    });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res;
  };

/** A token with all its role allows, for the account whose sign-in `signedIn` answers. */
async function tokenFrom(url: string, signedIn: Response) {
  const cookie = signedIn.headers.getSetCookie()[0]!.split(";")[0]!;
  const { scopes } = (await signedIn.json()) as { scopes: string[] };
  const signed = callOn(url, { cookie, origin: url });
  const made = await signed("POST", "/api/tokens", { name: "Rehearsal", scopes, author: "human" });
  return { signed, token: ((await made.json()) as { token: string }).token };
}

/** Notes with the ids another account's have: importing them must give the second its own. */
const SHARED = {
  format: "pad-export",
  version: 1,
  exported_at: "2026-01-02T03:04:05.000Z",
  notes: [
    { id: "SharedPage1", title: "Imported page", body: "See [[SharedNote1|the note]]" },
    { id: "SharedNote1", title: "Imported note", body: "In both", parent_id: "SharedPage1" },
  ].map((note) => ({
    parent_id: null,
    ...note,
    tags: [],
    author: "human",
    created_at: "2026-01-02T03:04:05.000Z",
    updated_at: "2026-01-02T03:04:05.000Z",
  })),
  views: [],
  pins: [],
};

/** One account's data: of each kind that a change can lose, or show to the other account. */
async function seed(call: Call, who: Account) {
  const make = async (note: object) =>
    ((await (await call("POST", "/api/notes", note)).json()) as { id: string }).id;
  const bytes = new TextEncoder().encode(`A file of ${who}'s\n`);
  const sent = await call("POST", `/api/files?name=${who}.txt`, bytes);
  const file = ((await sent.json()) as { id: string }).id;
  const page = await make({ title: `${who}'s page`, tags: ["status:doing"] });
  await call("PATCH", `/api/notes/${page}`, {
    body: `- [x] made\n- [ ] kept\n\n[${who}.txt](${filePath(file)})`,
  });
  await make({ title: `${who}'s subpage`, body: `Under [[${page}]]`, parent_id: page });
  await call("PUT", `/api/pins/${page}`);
  await call("POST", "/api/views", { name: `${who}'s view`, query: "#status:doing" });
  await call("DELETE", `/api/notes/${await make({ title: `${who}'s deleted note` })}`);
  await call("POST", "/api/import", SHARED);
}

/** Makes both accounts through the API, as people do, each with its data and a `pad` signed in. */
async function makeAccounts(url: string, setupToken: string, password: string) {
  const anyone = callOn(url);
  const admin = await tokenFrom(
    url,
    await anyone("POST", "/api/auth/setup", {
      setup_token: setupToken,
      username: "admin",
      password,
    }),
  );
  const invited = await admin.signed("POST", "/api/invites", { role_id: "member" });
  const { token: invite } = (await invited.json()) as { token: string };
  const member = await tokenFrom(
    url,
    await anyone(
      "POST",
      "/api/invites/accept",
      { username: "member", password },
      { [LINK_HEADER]: invite },
    ),
  );
  const tokens = { admin: admin.token, member: member.token };
  for (const who of ACCOUNTS)
    await seed(callOn(url, { authorization: `Bearer ${tokens[who]}` }), who);
  return tokens;
}

async function rehearse(from: string | undefined) {
  if ((await tell("/hello")) !== undefined)
    throw new Error("a rehearsal is running already: `bun run rehearse stop` ends it");
  if (existsSync(HOME)) {
    if (!existsSync(join(HOME, "homes")))
      throw new Error(`${HOME} isn't a rehearsal's folder, which this would delete`);
    console.error("Deleting what a rehearsal that was cut short left.");
    rmSync(HOME, { recursive: true, force: true });
  }

  const ended = Promise.withResolvers<void>();
  // Before anything is made, so that there is no moment when ending it leaves something.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.on(signal, () => ended.resolve());

  mkdirSync(homeOf("server"), { recursive: true, mode: 0o700 });
  const bucket = localBucket();
  const setupToken = crypto.randomUUID();
  const server = serverAt(await pickFreePort(), {
    ...bucket.settings,
    PAD_SETUP_TOKEN: setupToken,
  });
  const secret = crypto.randomUUID();
  let turn: Promise<unknown> = Promise.resolve();
  const control = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    // Another version may take a while to install.
    idleTimeout: 0,
    fetch: async (req) => {
      if (req.headers.get("authorization") !== secret) return new Response(null, { status: 403 });
      const { pathname, searchParams } = new URL(req.url);
      if (pathname === "/stop") {
        ended.resolve();
        await cleaned.promise;
      }
      if (pathname !== "/on") return new Response("ok");
      const going = turn.then(() => server.start(searchParams.get("ref") ?? ""));
      turn = going.catch(() => {});
      return going.then(
        (name) => new Response(name),
        (error: Error) => new Response(error.message, { status: 500 }),
      );
    },
  });
  const cleaned = Promise.withResolvers<void>();
  const state: State = { url: server.url, control: control.url.origin, secret };
  const write = () => writeFileSync(STATE, JSON.stringify(state), { mode: 0o600 });
  // Before the server is up, so that another start meanwhile doesn't take this one for a leftover.
  write();
  try {
    const starting = (async () => {
      const name = await server.start(from ?? "branch");
      const password = crypto.randomUUID();
      state.tokens = await makeAccounts(server.url, setupToken, password);
      write();
      console.error(`
Rehearsing on ${name}: ${server.url}
Accounts: admin and member, both with the password ${password}

  bun run rehearse pad [--as member] <args>   pad on this server
  bun run rehearse on <ref>|branch            the same data on another version
  bun run rehearse stop                       end it, as Ctrl+C here does, and delete everything
`);
    })();
    await Promise.race([starting.then(() => ended.promise), ended.promise]);
  } finally {
    await server.end();
    await bucket.stop();
    rmSync(HOME, { recursive: true, force: true });
    console.error("The rehearsal is over, and everything it made is deleted.");
    cleaned.resolve();
    await control.stop();
  }
}

/** Runs `pad` as one of the accounts, signed in to the rehearsal's server and to no other. */
async function pad(as: Account, args: string[]) {
  if ((await tell("/hello")) === undefined) throw new Error(NONE);
  const { url, tokens } = JSON.parse(readFileSync(STATE, "utf8")) as State;
  if (!tokens) throw new Error("the rehearsal is still starting: it says when it is ready");
  const folder = join(homeOf(as), ".config", "scratchpad");
  mkdirSync(folder, { recursive: true });
  // Written each time, so that a `pad login` tried here isn't where the next command goes.
  writeFileSync(join(folder, "config.json"), JSON.stringify({ url, token: tokens[as] }), {
    mode: 0o600,
  });
  const started = Bun.spawn(
    [process.execPath, "--no-env-file", join(REPOSITORY, "src", "cli.ts"), ...args],
    {
      env: bareEnv(process.env, homeOf(as)),
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => started.kill(signal));
  return started.exited;
}

const NONE = "no rehearsal is running: `bun run rehearse` starts one";

if (import.meta.main) {
  const asked = askedFor(process.argv.slice(2));
  if (!asked) {
    console.error(USAGE);
    process.exit(2);
  }
  try {
    if (asked.kind === "start") await rehearse(asked.from);
    else if (asked.kind === "pad") process.exit(await pad(asked.as, asked.args));
    else {
      const query = asked.kind === "on" ? `?${new URLSearchParams({ ref: asked.ref })}` : "";
      const answer = await tell(`/${asked.kind}${query}`);
      if (answer === undefined) throw new Error(NONE);
      console.log(asked.kind === "on" ? `Rehearsing on ${answer}` : "Ended, and deleted");
    }
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
