// What the tests of `pad`'s sign-ins and of what it writes in a home share.
import { lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join, relative } from "node:path";

import { ROOT, spawnEnv, type TestServer } from "@test/support";

/** Builds one of scripts/build.ts's targets as it ships. */
export const buildTarget = async (target: string, outfile: string) => {
  const proc = Bun.spawn(["bun", "scripts/build.ts", target, `--outfile=${outfile}`], {
    cwd: ROOT,
    env: spawnEnv(),
    stdout: "ignore",
    stderr: "pipe",
  });
  const [code, err] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
  if (code !== 0) throw new Error(`build ${target} failed (${code}): ${err}`);
};

/** What a program printed, once it is done. */
export const finished = async (proc: {
  stdout: ReadableStream;
  stderr: ReadableStream;
  exited: Promise<number>;
}) => {
  const [out, err] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  return { code: await proc.exited, out: out.trim(), err: err.trim(), raw: out };
};

/** The session cookie of the person, signed in to `server` in a browser. */
export const sessionCookie = async (server: TestServer, token: string) => {
  const res = await fetch(new URL("/api/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
  return res.headers.getSetCookie()[0]!.split(";")[0]!;
};

/**
 * What the person with that session does at a sign-in's address: approves it (or not), under
 * `author` if given, and is sent back to the program that asked.
 */
export const decideAs =
  (server: TestServer, cookie: string) =>
  async (
    address: string,
    {
      decision = "allow",
      author,
    }: { decision?: "allow" | "deny"; author?: string | undefined } = {},
  ) => {
    const query = Object.fromEntries(new URL(address).searchParams);
    const asked = await fetch(new URL("/api/oauth/authorization", server.url), {
      method: "POST",
      headers: { cookie, origin: server.url.origin, "content-type": "application/json" },
      body: JSON.stringify({ ...query, ...(author && { author }), decision }),
    });
    const { redirect_to } = (await asked.json()) as { redirect_to: string };
    return fetch(redirect_to);
  };

/** Every file under `root`, symlinks as `-> target`, so a comparison sees links too. */
export const snapshot = (root: string) => {
  const files = new Map<string, string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) files.set(relative(root, path), `-> ${readlinkSync(path)}`);
      else if (stat.isDirectory()) walk(path);
      else files.set(relative(root, path), readFileSync(path, "utf8"));
    }
  };
  walk(root);
  return files;
};
