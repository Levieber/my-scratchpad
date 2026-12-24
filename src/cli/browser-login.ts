// Signing `pad` in through the browser: a one-shot server on a loopback port receives the code the
// server sends the browser back with (RFC 8252), checked against the state `pad` made and the
// issuer it expects, and traded for tokens with the PKCE verifier. Nothing is typed or pasted, so no
// secret passes through the shell's history or `ps`.
import { randomBytes } from "node:crypto";

import { authorizeUrl, discover, exchangeCode, OAuthRefused, pkce, register } from "@/client/oauth";
import type { AskedAttribution, StoredOAuth } from "@/modules/access/domain/oauth";

const WAIT_MS = 5 * 60 * 1000;

const page = (heading: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><title>pad</title>
<body style="font-family:system-ui;margin:3rem"><h1>${heading}</h1><p>${body}</p></body>`;

const DONE = page("You can close this tab", "pad is signed in.");
const NOT_DONE = page("You can close this tab", "pad was not signed in. Go back to the terminal.");

export type LoginOptions = {
  waitMs?: number;
  /** The name the approval screen shows: `pad` unless it is an agent's. */
  clientName?: string;
  /** What is asked for: everything `pad` can be given, unless named. */
  scopes?: readonly string[];
  /** What it asks its writes to be recorded as, which the person can change. */
  writes?: AskedAttribution;
};

/**
 * Sends the person to `url` to approve `pad`, and resolves with the tokens it gets. `show` is told
 * the address to open (a browser that can't be opened leaves the person the address to visit).
 */
export const browserLogin = async (
  url: string,
  show: (authorizeAddress: string) => void,
  { waitMs = WAIT_MS, clientName, scopes, writes }: LoginOptions = {},
): Promise<StoredOAuth> => {
  const endpoints = await discover(url);
  const { verifier, challenge } = pkce();
  const state = randomBytes(16).toString("base64url");
  const { promise: arrived, resolve: arrive } = Promise.withResolvers<URL>();
  // What the browser's tab says waits for the outcome: it must not claim a sign-in that then fails.
  const { promise: outcome, resolve: finish } = Promise.withResolvers<boolean>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (req) => {
      const back = new URL(req.url);
      // Only the answer to this request counts: anything else that reaches the port (a favicon, a
      // page elsewhere guessing at it) is turned away without ending the wait.
      if (back.pathname !== "/callback" || back.searchParams.get("state") !== state)
        return new Response("Not found", { status: 404 });
      arrive(back);
      return new Response((await outcome) ? DONE : NOT_DONE, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const redirectUri = `http://127.0.0.1:${server.port}/callback`;
    const clientId = await register(endpoints, redirectUri, clientName);
    show(authorizeUrl(endpoints, { clientId, redirectUri, challenge, state, scopes, writes }));
    const back = await Promise.race([
      arrived,
      new Promise<never>((_, fail) => {
        timer = setTimeout(
          () => fail(new OAuthRefused("Timed out waiting for the approval in the browser.")),
          waitMs,
        );
      }),
    ]);
    const error = back.searchParams.get("error");
    if (error)
      throw new OAuthRefused(
        error === "access_denied"
          ? "The sign-in was denied in the browser."
          : (back.searchParams.get("error_description") ?? error),
      );
    // RFC 9207: the answer must come from the server asked, not another that was in the way.
    if (back.searchParams.get("iss") !== new URL(url).origin)
      throw new OAuthRefused("The answer did not come from the server that was asked.");
    const code = back.searchParams.get("code");
    if (!code) throw new OAuthRefused("The browser's answer carried no code.");
    const tokens = await exchangeCode(endpoints, { clientId, code, redirectUri, verifier });
    finish(true);
    return tokens;
  } finally {
    // A no after a yes changes nothing: the page already went out.
    finish(false);
    clearTimeout(timer);
    // Not forced: the page the browser is waiting for is still being sent.
    void server.stop();
  }
};
