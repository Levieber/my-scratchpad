// Each local agent's own OAuth sign-in: narrower than the person's `pad login`, in a private file
// of its own that the agent's config only names (`--agent <name>`), and revoked when it is removed.
// Its MCP server and its `pad` share the one sign-in.
import { rmSync } from "node:fs";

import * as Effect from "effect/Effect";

import { browserLogin } from "@/cli/browser-login";
import { NoOAuth, revoke } from "@/client/oauth";
import { renewSignIn } from "@/client/oauth-file";
import { readClientFile, writeClientFile } from "@/config/client";
import {
  AGENT_CLIENTS,
  AGENT_SCOPES,
  type AskedAttribution,
  GRANTABLE_SCOPES,
  type StoredOAuth,
} from "@/shared/oauth";

/** What the grant needs from the outside, so a test can stand in for the browser and the server. */
export type Ways = {
  login: (
    url: string,
    show: (address: string) => void,
    options: { clientName: string; scopes: readonly string[]; writes: AskedAttribution },
  ) => Promise<StoredOAuth>;
  revoke: (url: string, grant: StoredOAuth) => Promise<void>;
  /** Spends the grant's refresh token: `undefined` when the server no longer holds the grant. */
  renew: (path: string, url: string, grant: StoredOAuth) => Promise<StoredOAuth | undefined>;
  show: (address: string) => void;
};

export const realWays = (show: (address: string) => void): Ways => ({
  login: browserLogin,
  revoke,
  renew: (path, url, grant) => renewSignIn(path, url, grant.refresh_token),
  show,
});

/** The defaults and what the person added, each once; a scope an app can't be given is refused. */
export const scopesFor = (extra: readonly string[]) => {
  const unknown = extra.filter((s) => !(GRANTABLE_SCOPES as readonly string[]).includes(s));
  if (unknown.length > 0)
    throw new Error(
      `Not a scope an agent can be given: ${unknown.join(", ")}. Scopes: ${GRANTABLE_SCOPES.join(", ")}`,
    );
  return [...new Set([...AGENT_SCOPES, ...extra])];
};

const sameScopes = (held: readonly string[] | undefined, wanted: readonly string[]) =>
  held !== undefined && held.length === wanted.length && wanted.every((s) => held.includes(s));

const bare = (url: string) => url.replace(/\/$/, "");

/**
 * Makes the agent's sign-in at `path` the one for `url` with exactly `scopes`, asked to write as
 * `writes`: kept when it is already that, else the old one is revoked and the person approves a new
 * one in the browser.
 * A server that asks for no token needs no grant: the file only names it.
 */
export const ensureGrant = async (
  options: {
    name: string;
    path: string;
    url: string;
    scopes: readonly string[];
    writes: { author: string; caller: string };
  },
  ways: Ways,
): Promise<"kept" | "granted" | "open"> => {
  const { name, path, scopes, writes } = options;
  const url = bare(options.url);
  const held = await Effect.runPromise(readClientFile(path));
  const sameWriter = held.author === writes.author && held.caller === writes.caller;
  if (held.oauth && bare(held.url ?? "") === url && sameScopes(held.scopes, scopes) && sameWriter) {
    // Kept only while the server still holds it: one revoked in Settings is made again.
    const live = await ways.renew(path, url, held.oauth).then(
      (next) => next !== undefined,
      // A server that can't be reached says nothing about the grant.
      () => true,
    );
    if (live) return "kept";
  }
  let grant: StoredOAuth;
  try {
    grant = await ways.login(url, ways.show, {
      clientName: name,
      scopes,
      writes: { ...writes, clients: AGENT_CLIENTS },
    });
  } catch (error) {
    if (!(error instanceof NoOAuth)) throw error;
    if (held.oauth && held.url) await ways.revoke(bare(held.url), held.oauth);
    writeClientFile(path, { url, ...writes });
    return "open";
  }
  // Replaced only once the new one is in hand, so a refusal in the browser loses nothing.
  if (held.oauth && held.url) await ways.revoke(bare(held.url), held.oauth);
  writeClientFile(path, { url, oauth: grant, scopes: [...scopes], ...writes });
  return "granted";
};

/** Ends the agent's sign-in at the server and removes its file. */
export const dropGrant = async (path: string, ways: Pick<Ways, "revoke">) => {
  const held = await Effect.runPromise(readClientFile(path));
  if (held.oauth && held.url) await ways.revoke(bare(held.url), held.oauth);
  rmSync(path, { force: true });
};

/**
 * Who the sign-in at `path` writes as: what the server holds, since the person may have typed
 * another name as they approved it; what the file says when the server can't be asked, or asks for
 * no token. `undefined` when there is no sign-in, or the server has ended it.
 */
export const authorOf = async (path: string): Promise<string | undefined> => {
  const { url: named, oauth, author } = await Effect.runPromise(readClientFile(path));
  if (named === undefined || !oauth) return named === undefined ? undefined : author;
  const url = bare(named);
  const ask = (token: string) =>
    fetch(`${url}/api/oauth/grant`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
  try {
    let res = await ask(oauth.access_token);
    if (res.status === 401) {
      const next = await renewSignIn(path, url, oauth.refresh_token);
      if (!next) return undefined;
      res = await ask(next.access_token);
    }
    if (!res.ok) return author;
    const grant = (await res.json()) as { author?: unknown };
    return typeof grant.author === "string" ? grant.author : author;
  } catch {
    return author;
  }
};
