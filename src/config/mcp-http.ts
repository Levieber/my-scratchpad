// What the MCP server reads when it serves MCP clients over HTTP (`bun src/mcp-http.ts`). Where the
// API lives and the token it is called with come from ClientConfig, as for the stdio server.
import * as Config from "effect/Config";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { bindHost, optional, publicOrigin } from "./env";

export const DEFAULT_MCP_PORT = 7778;

/** Where claude.ai (web, desktop and mobile alike) sends the person back to. */
export const DEFAULT_OAUTH_REDIRECTS = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
];

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * `http://` on the person's own machine: how a local client (Claude Code, the MCP Inspector)
 * receives a code. Always allowed, whatever PAD_OAUTH_REDIRECTS says.
 */
export const isLoopbackRedirect = (uri: string) => {
  try {
    const url = new URL(uri);
    return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname) && !uri.includes("#");
  } catch {
    return false;
  }
};

// Schemes a browser handles itself rather than handing to an app: a code sent there goes nowhere
// anyone registered, or runs as a page.
const NOT_AN_APP = new Set(["javascript:", "data:", "file:", "blob:", "about:", "vbscript:"]);

/** Why `entry` can't be an allowed redirect, if it can't. */
const redirectProblem = (entry: string) => {
  let url: URL;
  try {
    url = new URL(entry);
  } catch {
    return "is not an absolute URI";
  }
  if (entry.includes("#")) return "has a fragment";
  if (url.protocol === "http:" && !LOOPBACK_HOSTS.has(url.hostname))
    return "is http: to a host other than loopback (use https:)";
  if (NOT_AN_APP.has(url.protocol)) return `uses ${url.protocol}, which no app receives`;
  return undefined;
};

const entries = (list: string) =>
  list
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");

const RedirectList = Schema.String.pipe(
  Schema.check(
    Schema.makeFilter((raw: string) => {
      if (raw.trim() === "") return true;
      const list = entries(raw);
      if (list.length === 0) return "names no redirect URI";
      for (const entry of list) {
        const problem = redirectProblem(entry);
        if (problem) return `${entry} ${problem}`;
      }
      return true;
    }),
  ),
);

/**
 * PAD_OAUTH_REDIRECTS: the exact redirect URIs a code may be sent to, comma-separated. Set, it
 * replaces claude.ai's callbacks; a bad entry fails startup rather than falling back, since a
 * fallback would let in clients the owner meant to leave out.
 */
const oauthRedirects = Config.option(Config.schema(RedirectList, "PAD_OAUTH_REDIRECTS")).pipe(
  Config.map((value) =>
    Option.match(
      Option.filter(value, (list) => list.trim() !== ""),
      {
        onNone: () => DEFAULT_OAUTH_REDIRECTS,
        onSome: entries,
      },
    ),
  ),
);

export const McpHttpConfig = Config.all({
  host: bindHost,
  // PORT first: the platform routes to it. PAD_PORT is the API's port locally, so not this one.
  port: Config.all([
    Config.option(Config.Port("PORT")),
    Config.option(Config.Port("PAD_MCP_PORT")),
  ]).pipe(
    Config.map(([platform, own]) =>
      Option.getOrElse(
        Option.orElse(platform, () => own),
        () => DEFAULT_MCP_PORT,
      ),
    ),
  ),
  // The address clients reach this server at. Railway names it in RAILWAY_PUBLIC_DOMAIN once
  // the service has a domain. The issuer and the resource are this origin: OAuth compares them as
  // strings, so a path or a trailing slash would make every token's audience disagree.
  publicUrl: publicOrigin("PAD_MCP_URL"),
  // Signs the connectors' tokens. Unset, it is derived from PAD_TOKEN; set it to sign every
  // connector out without changing PAD_TOKEN.
  oauthSecret: Config.map(optional("PAD_OAUTH_SECRET"), Option.map(Redacted.make)),
  oauthRedirects,
  // Unset, each connector writes as the client_name it registered with.
  author: optional("PAD_AUTHOR"),
  production: Config.map(optional("NODE_ENV"), (env) => Option.getOrNull(env) === "production"),
}).pipe(
  Config.map(({ publicUrl, ...config }) => ({
    ...config,
    publicUrl: Option.getOrElse(publicUrl, () => `http://127.0.0.1:${config.port}`),
  })),
);
