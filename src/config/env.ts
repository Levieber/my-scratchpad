// What the configs (server, client, MCP over HTTP) read the same way: environment variables, the XDG
// folders and the JSON files under ~/.config/scratchpad. Every config is Effect `Config`, so a value
// that is set but malformed (PAD_PORT=abc) fails at startup instead of becoming NaN.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

// Empty counts as unset: `PAD_TOKEN= pad ls` is how a shell clears one for a command.
export const optional = (name: string) =>
  Config.option(Config.String(name)).pipe(Config.map(Option.filter((v) => v !== "")));

export const xdg = (name: string, fallback: string) =>
  Config.String(name).pipe(Config.withDefault(join(homedir(), fallback)));

// Railway (and most PaaS) inject PORT and expect the app on 0.0.0.0.
export const platformPort = Config.option(Config.Port("PORT"));

/** `PAD_HOST`, else every interface on a platform (it sets PORT), else loopback. */
export const bindHost = Config.all([optional("PAD_HOST"), platformPort]).pipe(
  Config.map(([host, platform]) =>
    Option.getOrElse(host, () => (Option.isSome(platform) ? "0.0.0.0" : "127.0.0.1")),
  ),
);

export const port = Config.all([Config.option(Config.Port("PAD_PORT")), platformPort]).pipe(
  Config.map(([own, platform]) =>
    Option.getOrElse(
      Option.orElse(own, () => platform),
      () => 7777,
    ),
  ),
);

/** A file in `~/.config/scratchpad` (or under `XDG_CONFIG_HOME`). */
export const configFile = (name: string) =>
  Config.map(xdg("XDG_CONFIG_HOME", ".config"), (dir) => join(dir, "scratchpad", name));

/** The JSON object in `path`; `{}` when the file is missing, broken or not an object. */
export const readJsonFile = (path: string) =>
  Effect.sync((): Record<string, unknown> => {
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });

const isOrigin = (value: string) => {
  try {
    const url = new URL(value);
    return (
      (["https:", "http:"].includes(url.protocol) &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash) ||
      "must be an origin, like https://pad.example.com (no path)"
    );
  } catch {
    return "must be an origin, like https://pad.example.com (no path)";
  }
};

/** An address with no path, query or fragment: `https://pad.example.com`. */
const Origin = Schema.String.pipe(Schema.check(Schema.makeFilter(isOrigin)));

/** `name` as an origin when it is set; no fallback to a platform's domain. */
export const explicitOrigin = (name: string) =>
  Config.option(Config.schema(Schema.Union([Schema.Literal(""), Origin]), name)).pipe(
    Config.map((value) =>
      Option.map(
        Option.filter(value, (v) => v !== ""),
        (url) => new URL(url).origin,
      ),
    ),
  );

/**
 * `name` as an origin, else `https://$RAILWAY_PUBLIC_DOMAIN`: the address people reach a server at
 * when that isn't where it listens (behind a proxy, on a platform). None when neither is set.
 */
export const publicOrigin = (name: string) =>
  Config.all([
    Config.option(Config.schema(Schema.Union([Schema.Literal(""), Origin]), name)).pipe(
      Config.map(Option.filter((v) => v !== "")),
    ),
    optional("RAILWAY_PUBLIC_DOMAIN"),
  ]).pipe(
    Config.map(([own, domain]) =>
      Option.orElse(
        Option.map(own, (url) => new URL(url).origin),
        () => Option.map(domain, (d) => `https://${d}`),
      ),
    ),
  );
