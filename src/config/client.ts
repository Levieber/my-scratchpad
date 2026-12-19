// Client-side settings written by `pad login`, so the CLI and MCP server can point at a
// local or a deployed (Railway) server without juggling env vars.
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import type { StoredOAuth } from "@/shared/oauth";

import { configFile, optional, port, readJsonFile } from "./env";

/** What `pad login` writes: the server, and either a token typed in or an OAuth sign-in. */
export type ClientFile = { url?: string; token?: string; oauth?: StoredOAuth };

const readOAuth = (value: unknown): StoredOAuth | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const { client_id, access_token, refresh_token, expires_at } = value as Record<string, unknown>;
  return typeof client_id === "string" &&
    typeof access_token === "string" &&
    typeof refresh_token === "string" &&
    typeof expires_at === "number"
    ? { client_id, access_token, refresh_token, expires_at }
    : undefined;
};

export const readClientFile = (path: string) =>
  Effect.map(readJsonFile(path), (file): ClientFile => {
    const oauth = readOAuth(file["oauth"]);
    return {
      ...(typeof file["url"] === "string" && { url: file["url"] }),
      ...(typeof file["token"] === "string" && { token: file["token"] }),
      ...(oauth && { oauth }),
    };
  });

/**
 * Written whole to a file beside it and moved into place, so a reader never sees half a file, and
 * private to the person: it holds a credential.
 */
export const writeClientFile = (path: string, file: ClientFile) => {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(file, null, 2) + "\n", { mode: 0o600 });
  renameSync(temp, path);
};

/** Where the API lives and the token to send. Env wins over `pad login`. */
export class ClientConfig extends Context.Service<
  ClientConfig,
  {
    /** The file `pad login` writes. */
    readonly path: string;
    readonly url: string;
    readonly token: Option.Option<Redacted.Redacted>;
    /**
     * The sign-in `pad login` made through the browser, when it is what authenticates: a token
     * from the environment or typed in at login comes first.
     */
    readonly oauth: Option.Option<StoredOAuth>;
  }
>()("pad/ClientConfig") {
  static readonly layer = Layer.effect(
    ClientConfig,
    Effect.gen(function* () {
      const path = yield* configFile("config.json");
      const file = yield* readClientFile(path);
      const env = yield* Config.all({
        url: optional("PAD_URL"),
        token: optional("PAD_TOKEN"),
        port,
      });
      const url = Option.getOrElse(env.url, () => file.url ?? `http://127.0.0.1:${env.port}`);
      const token = Option.orElse(env.token, () => Option.fromNullishOr(file.token || undefined));
      const effective = url.replace(/\/$/, "");
      // A sign-in is the server's that issued it: pointed at another by PAD_URL, `pad` doesn't
      // hand it that server's token, nor post its refresh token there.
      const issuer = file.url?.replace(/\/$/, "");
      const oauth =
        Option.isNone(token) && issuer === effective
          ? Option.fromNullishOr(file.oauth)
          : Option.none();
      return {
        path,
        url: effective,
        token: Option.map(token, Redacted.make),
        oauth,
      };
    }),
  );
}
