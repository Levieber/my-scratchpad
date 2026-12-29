// Which server `pad` talks to, and running one.
import { rmSync } from "node:fs";

import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { browserLogin } from "@/cli/browser-login";
import { Author, chomp, notAnAgents, out, readText, reported, usage } from "@/cli/root";
import { ApiError, Client } from "@/client/client";
import { NoOAuth, revoke } from "@/client/oauth";
import { type ClientFile, ClientConfig, readClientFile, writeClientFile } from "@/config/client";
import type { StoredOAuth } from "@/modules/access/domain/oauth";
import { canBeToken } from "@/modules/access/domain/tokens";
import { openCommand } from "@/shared/domain/platform";

/** Someone is waiting to know whether it answers: past this, it doesn't. */
const STATUS_WAIT = "5 seconds";

export const status = Command.make(
  "status",
  {},
  Effect.fn(function* () {
    const config = yield* ClientConfig;
    const profile = Option.getOrUndefined(config.profile);
    const who = profile?.author ?? (yield* Author);
    const health = yield* (yield* Client).health().pipe(Effect.timeout(STATUS_WAIT), Effect.option);
    const ok = Option.isSome(health);
    const version = Option.getOrUndefined(health)?.version ?? null;
    const token = Option.isSome(config.token);
    const other = Option.getOrUndefined(config.otherUrl);
    const auth = Option.isSome(config.oauth) ? "browser" : token ? "token" : "none";
    const info = {
      url: config.url,
      reachable: ok,
      version,
      token,
      auth,
      author: who,
      caller: profile?.caller ?? null,
      agent: profile?.name ?? null,
      config: config.path,
    };
    yield* out(
      info,
      () =>
        `${config.url}  ${other || profile?.missing ? "not asked" : ok ? "reachable" : "UNREACHABLE"}${version ? ` (${version})` : ""}${token ? " (token set)" : auth === "browser" ? " (signed in with the browser)" : ""}  as ${who}${profile ? ` (agent ${profile.name}${profile.missing ? ", not signed in" : ""})` : ""}${other ? `\nPAD_URL names another server, ${other}: commands are refused until one of the two goes` : ""}`,
    );
    if (!ok) process.exitCode = 1;
  }, reported),
).pipe(Command.withDescription("Show which server is in use; exits 1 when it doesn't answer"));

export const login = Command.make(
  "login",
  {
    url: Argument.String("url"),
    tokenStdin: Flag.Boolean("token-stdin").pipe(
      Flag.withDescription(
        "Read an access token from stdin instead of signing in through the browser (SSH, scripts)",
      ),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    yield* notAnAgents("pad login");
    const url = a.url.replace(/\/$/, "");
    const { path } = yield* ClientConfig;
    // Checked through the API itself: a notes request is the first thing that needs the token.
    const check = (token: Option.Option<Redacted.Redacted>) =>
      Effect.flatMap(Effect.service(Client), (c) => c.list({ limit: 1 })).pipe(
        Effect.provide(Client.layerWith({ url, author: "human", token })),
        Effect.mapError((e) =>
          e.status === 0
            ? new ApiError({ status: 0, message: `Cannot reach ${url}` })
            : e.status === 401
              ? new ApiError({
                  status: 401,
                  message: Option.isSome(token)
                    ? "Server rejected the token."
                    : `${url} needs a sign-in and offers none through the browser: pad login ${url} --token-stdin`,
                })
              : e,
        ),
      );
    const save = (file: ClientFile) => Effect.sync(() => writeClientFile(path, file));
    const saved = (how: string) =>
      out({ url, saved: path }, () => `Now using ${url}${how} (saved to ${path})`);

    if (a.tokenStdin) {
      const token = yield* Effect.map(readText(), chomp);
      if (token === "") return yield* usage("--token-stdin needs the token on stdin.");
      if (!canBeToken(token))
        return yield* usage(
          "--token-stdin needs the token alone on stdin, and what came has spaces, more lines or other characters that no token has.",
        );
      yield* check(Option.some(Redacted.make(token)));
      yield* save({ url, token });
      return yield* saved("");
    }

    const signedIn = yield* Effect.tryPromise({
      try: () =>
        browserLogin(
          url,
          (address) => {
            process.stderr.write(
              `Approve pad in your browser. If it doesn't open, visit:\n${address}\n(No browser here? Use: pad login ${url} --token-stdin)\n`,
            );
            try {
              Bun.spawn(openCommand(process.platform, address), {
                stdout: "ignore",
                stderr: "ignore",
              }).unref();
            } catch {
              // The address above is how to go on.
            }
          },
          // It is the person at the keyboard, unless they say otherwise as they approve.
          { writes: { author: "human" } },
        ),
      catch: (e) => e,
    }).pipe(
      Effect.map(Option.some),
      // A server that asks for no token has no sign-in: nothing to approve, so it is used as it is.
      Effect.catchIf(
        (e) => e instanceof NoOAuth,
        () => Effect.as(check(Option.none()), Option.none<StoredOAuth>()),
      ),
      Effect.mapError((e) =>
        e instanceof ApiError
          ? e
          : usage(e instanceof Error ? e.message : "The browser sign-in failed."),
      ),
    );
    if (Option.isNone(signedIn)) {
      yield* save({ url });
      return yield* saved(" (it asks for no token)");
    }
    // Signing in again replaces the old sign-in, which the server should not go on holding.
    const before = yield* readClientFile(path);
    if (before.oauth && before.url?.replace(/\/$/, "") === url)
      yield* Effect.promise(() => revoke(url, before.oauth!));
    yield* save({ url, oauth: signedIn.value });
    return yield* saved(", signed in with your browser");
  }, reported),
).pipe(
  Command.withDescription(
    "Sign in to a server (e.g. Railway) through the browser; --token-stdin for SSH and scripts",
  ),
);

export const logout = Command.make(
  "logout",
  {},
  Effect.fn(function* () {
    yield* notAnAgents("pad logout");
    const { path } = yield* ClientConfig;
    // The server forgets the grant too, so a copy of the file is no way back in. The file's own
    // sign-in and server, whatever PAD_TOKEN or PAD_URL say for this run.
    const file = yield* readClientFile(path);
    if (file.oauth && file.url) {
      const { oauth, url } = file;
      yield* Effect.promise(() => revoke(url.replace(/\/$/, ""), oauth));
    }
    yield* Effect.sync(() => rmSync(path, { force: true }));
    yield* out({ removed: path }, () => "Back to the local server.");
  }, reported),
).pipe(Command.withDescription("Back to the local server"));

export const serve = Command.make(
  "serve",
  {},
  Effect.fn(function* () {
    // Loaded only for this command: the rest of the CLI never needs the server's modules.
    const { main } = yield* Effect.promise(() => import("@/app/server/serve"));
    return yield* main.pipe(
      Effect.mapError((e) => usage(e.message)),
      // Its stdout is a log, not an answer: a line that is lost doesn't end or fail the server.
      Effect.provideService(Console.Console, console),
    );
  }, reported),
).pipe(Command.withDescription("Run the API + PWA server"));

export const open = Command.make(
  "open",
  {},
  Effect.fn(function* () {
    const { url } = yield* ClientConfig;
    yield* Effect.sync(() => Bun.spawn(openCommand(process.platform, url)));
  }, reported),
).pipe(Command.withDescription("Open the PWA in a browser"));
