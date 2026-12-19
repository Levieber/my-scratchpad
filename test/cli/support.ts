// What the tests of `pad`'s sign-ins and of what it writes in a home share.
import { lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join, relative } from "node:path";

import type { TestServer } from "@test/support";

/** The person, signed in to `server`: approves the sign-in at an address, under `author` if given. */
export const approver = async (server: TestServer, token: string) => {
  const session = await fetch(new URL("/api/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
  const cookie = session.headers.getSetCookie()[0]!.split(";")[0]!;
  return async (address: string, author?: string) => {
    const query = Object.fromEntries(new URL(address).searchParams);
    const asked = await fetch(new URL("/api/oauth/authorization", server.url), {
      method: "POST",
      headers: { cookie, origin: server.url.origin, "content-type": "application/json" },
      body: JSON.stringify({ ...query, ...(author && { author }), decision: "allow" }),
    });
    const { redirect_to } = (await asked.json()) as { redirect_to: string };
    return fetch(redirect_to);
  };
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
