// The redirect URIs an app signed in with OAuth may be sent back to: what the API enforces and the
// remote MCP server reads for the origins of hosted clients.
import * as Config from "effect/Config";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { redirectProblem } from "@/modules/access/domain/oauth";

/** Where claude.ai (web, desktop and mobile alike) sends the person back to. */
export const DEFAULT_OAUTH_REDIRECTS = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
];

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
        if (problem) return problem.message;
      }
      return true;
    }),
  ),
);

/**
 * PAD_OAUTH_REDIRECTS: the exact redirect URIs a code may be sent to, comma-separated (the API
 * server enforces them; the MCP routes read them for the origins of hosted clients). Set, it
 * replaces claude.ai's callbacks; a bad entry fails startup rather than falling back, since a
 * fallback would let in clients the owner meant to leave out.
 */
export const oauthRedirects = Config.option(
  Config.schema(RedirectList, "PAD_OAUTH_REDIRECTS"),
).pipe(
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
