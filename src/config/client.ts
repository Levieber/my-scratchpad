// Client-side settings written by `pad login`, so the CLI and MCP server can point at a
// local or a deployed (Railway) server without juggling env vars.
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import type { StoredOAuth } from "@/shared/oauth";

import { configFile, optional, port, readJsonFile } from "./env";

/** What `pad login` writes: the server, and either a token typed in or an OAuth sign-in. */
export type ClientFile = {
  url?: string;
  token?: string;
  oauth?: StoredOAuth;
  /** The scopes the sign-in was asked for: an agent's grant is renewed when they change. */
  scopes?: string[];
};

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
      ...(Array.isArray(file["scopes"]) &&
        file["scopes"].every((s) => typeof s === "string") && { scopes: file["scopes"] }),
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

/** What an agent may be called: it becomes a file name, so nothing that could leave the folder. */
export const AGENT_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** `~/.config/scratchpad/agents/<name>.json`: one agent's own sign-in, private to the person. */
export const agentFile = (name: string) =>
  Effect.gen(function* () {
    if (!AGENT_NAME.test(name))
      return yield* Effect.fail(
        new Error(`"${name}" is not an agent name: lowercase letters, digits and dashes`),
      );
    return yield* configFile(join("agents", `${name}.json`));
  });

/** Where the API lives and the token to send. Env wins over `pad login`. */
export class ClientConfig extends Context.Service<
  ClientConfig,
  {
    /** The file the sign-in is read from and renewed in: `pad login`'s, or an agent's own. */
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
  /**
   * Reading `file` (an agent's grant, which holds no secret in any config or argument) in place of
   * `pad login`'s. `PAD_TOKEN` and `PAD_URL` still win over what it holds.
   */
  static readonly layerAt = (file?: string) => ClientConfig.build(file);

  /** `pad login`'s file, or the one `PAD_TOKEN_FILE` names. */
  static readonly layer = ClientConfig.build();

  private static build(chosen?: string) {
    return Layer.effect(
      ClientConfig,
      Effect.gen(function* () {
        const named = chosen ?? Option.getOrUndefined(yield* optional("PAD_TOKEN_FILE"));
        const path = named ?? (yield* configFile("config.json"));
        const file = yield* readClientFile(path);
        const env = yield* Config.all({
          url: optional("PAD_URL"),
          token: optional("PAD_TOKEN"),
          port,
        });
        // A file named on purpose (an agent's own sign-in) is the whole answer: a PAD_TOKEN or
        // PAD_URL left in the agent's shell must not hand it the person's full access.
        const fromEnv =
          named === undefined ? env : { ...env, url: Option.none(), token: Option.none() };
        const url = Option.getOrElse(fromEnv.url, () => file.url ?? `http://127.0.0.1:${env.port}`);
        const token = Option.orElse(fromEnv.token, () =>
          Option.fromNullishOr(file.token || undefined),
        );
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
}
