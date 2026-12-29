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

import { normalizeAuthor } from "@/modules/access/domain/author";
import type { StoredOAuth } from "@/modules/access/domain/oauth";
import { RELEASES_API } from "@/shared/domain/release";

import { configFile, optional, port, readJsonFile } from "./env";

/** The author the environment gives; an agent's own sign-in says its own instead. */
export const givenAuthor = optional("PAD_AUTHOR");

/** The model that runs `pad`, unless `--model` says it. */
export const givenModel = optional("PAD_MODEL");

/** Where releases of `pad` are looked for. */
export const releasesApi = Config.map(
  optional("PAD_RELEASES_API"),
  Option.getOrElse(() => RELEASES_API),
);

/** Whether the person turned the look for a newer `pad` off: set to anything but 0 or false. */
export const updateCheckOff = Config.map(
  optional("PAD_NO_UPDATE_CHECK"),
  Option.exists((value) => !["0", "false"].includes(value.toLowerCase())),
);

/** What `pad login` writes: the server, and either a token typed in or an OAuth sign-in. */
export type ClientFile = {
  url?: string;
  token?: string;
  oauth?: StoredOAuth;
  /** The scopes the sign-in was asked for: an agent's grant is renewed when they change. */
  scopes?: string[];
  /** Who an agent's writes are by, and the program it is, as its sign-in was asked for. */
  author?: string;
  caller?: string;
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
      ...(typeof file["author"] === "string" && { author: file["author"] }),
      ...(typeof file["caller"] === "string" && { caller: file["caller"] }),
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

/** Whose sign-in to use: an agent's own file, by its name, or any file. */
export type SignIn = { agent: string } | { file: string };

/**
 * An agent's sign-in, chosen by name. It is never traded for another: without its file there is no
 * server to ask and nobody to write as, and what is then asked of the API says so instead.
 */
export type Profile = { name: string; author: string; caller: string; missing: boolean };

/** Where the API lives and the token to send. Env wins over `pad login`. */
export class ClientConfig extends Context.Service<
  ClientConfig,
  {
    /** The file the sign-in is read from and renewed in: `pad login`'s, or an agent's own. */
    readonly path: string;
    readonly url: string;
    readonly token: Option.Option<Redacted.Redacted>;
    /** Whether that token is `PAD_TOKEN`'s, which a new sign-in wouldn't replace. */
    readonly tokenInEnv: boolean;
    /** The command that makes this sign-in again, where it is read from. */
    readonly signIn: string;
    /**
     * The sign-in `pad login` made through the browser, when it is what authenticates: a token
     * from the environment or typed in at login comes first.
     */
    readonly oauth: Option.Option<StoredOAuth>;
    /** Set when the sign-in is an agent's, chosen by its name. */
    readonly profile: Option.Option<Profile>;
    /**
     * The server `PAD_URL` names, when the shell also chose a sign-in for another one: whoever
     * typed it would otherwise write to that other one without knowing.
     */
    readonly otherUrl: Option.Option<string>;
  }
>()("pad/ClientConfig") {
  /**
   * The sign-in chosen on the command line, which holds no secret there; else the agent `PAD_AGENT`
   * names, the file `PAD_TOKEN_FILE` names, or `pad login`'s.
   */
  static readonly layerAt = (chosen?: SignIn) => ClientConfig.build(chosen);

  static readonly layer = ClientConfig.build();

  /** The person's own, whichever agent's shell this runs in. */
  static readonly operator = ClientConfig.build(undefined, false);

  private static build(chosen?: SignIn, readsAgent = true) {
    return Layer.effect(
      ClientConfig,
      Effect.gen(function* () {
        const envAgent = chosen || !readsAgent ? Option.none() : yield* optional("PAD_AGENT");
        const agent =
          chosen && "agent" in chosen ? chosen.agent : Option.getOrUndefined(envAgent)?.trim();
        const named =
          agent !== undefined
            ? yield* agentFile(agent)
            : chosen && "file" in chosen
              ? chosen.file
              : Option.getOrUndefined(yield* optional("PAD_TOKEN_FILE"));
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
        const local = `http://127.0.0.1:${env.port}`;
        const url = Option.getOrElse(fromEnv.url, () => file.url ?? local);
        const effective = url.replace(/\/$/, "");
        const inFile = chosen !== undefined && "file" in chosen;
        const otherUrl =
          named === undefined || inFile
            ? Option.none()
            : Option.filter(env.url, (asked) => asked.replace(/\/$/, "") !== effective);
        // What the file holds is for the server it names (the local one, if none): pointed at
        // another by PAD_URL, `pad` sends it neither the token, typed in or issued, nor the
        // refresh token.
        const isItsServer = effective === (file.url ?? local).replace(/\/$/, "");
        const token = Option.orElse(fromEnv.token, () =>
          Option.fromNullishOr((isItsServer && file.token) || undefined),
        );
        const oauth =
          Option.isNone(token) && isItsServer ? Option.fromNullishOr(file.oauth) : Option.none();
        return {
          path,
          url: effective,
          token: Option.map(token, Redacted.make),
          tokenInEnv: Option.isSome(fromEnv.token),
          signIn:
            agent !== undefined
              ? `pad agent add ${agent}`
              : `${inFile ? `PAD_TOKEN_FILE="${path}" ` : ""}pad login ${effective}`,
          oauth,
          otherUrl,
          profile: Option.map(Option.fromUndefinedOr(agent), (name): Profile => ({
            name,
            author: file.author ?? normalizeAuthor(name),
            caller: file.caller ?? name,
            missing: file.url === undefined,
          })),
        };
      }),
    );
  }
}
