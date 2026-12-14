// Which server `pad` talks to, and running one.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { t } from "@/cli/i18n";
import { Author, out, reported, usage } from "@/cli/root";
import { Client, failure } from "@/client/client";
import { ClientConfig } from "@/config/client";
import { openCommand } from "@/shared/platform";

export const status = Command.make(
  "status",
  {},
  Effect.fn(function* () {
    const config = yield* ClientConfig;
    const who = yield* Author;
    const health = yield* (yield* Client).health().pipe(Effect.option);
    const ok = Option.isSome(health);
    const version = Option.getOrUndefined(health)?.version ?? null;
    const token = Option.isSome(config.token);
    const info = {
      url: config.url,
      reachable: ok,
      version,
      token,
      author: who,
      config: config.path,
    };
    yield* out(
      info,
      () =>
        `${config.url}  ${ok ? t.cli.reachable : t.cli.unreachableShort}${version ? ` (${version})` : ""}${token ? ` ${t.cli.tokenSet}` : ""}  ${t.cli.as(who)}`,
    );
  }, reported),
).pipe(Command.withDescription(t.cli.help.status));

export const login = Command.make(
  "login",
  { url: Argument.String("url"), token: Argument.String("token").pipe(Argument.optional) },
  Effect.fn(function* (a) {
    const url = a.url.replace(/\/$/, "");
    const token = Option.filter(
      Option.orElse(a.token, () =>
        Option.fromNullishOr(process.stdin.isTTY ? prompt(t.cli.tokenPrompt) : undefined),
      ),
      (typed) => typed !== "",
    );
    // Checked through the API itself: a notes request is the first thing that needs the token.
    yield* Effect.flatMap(Effect.service(Client), (c) => c.list({ limit: 1 })).pipe(
      Effect.provide(
        Client.layerWith({ url, author: "human", token: Option.map(token, Redacted.make) }),
      ),
      Effect.mapError((e) =>
        e.status === 0
          ? failure(0, (d) => d.cli.cannotReach(url))
          : e.status === 401
            ? failure(401, (d) => d.cli.tokenRejected)
            : e,
      ),
    );
    const { path } = yield* ClientConfig;
    yield* Effect.sync(() => {
      mkdirSync(dirname(path), { recursive: true });
      const saved = { url, token: Option.getOrUndefined(token) };
      writeFileSync(path, JSON.stringify(saved, null, 2) + "\n", { mode: 0o600 });
    });
    yield* out({ url, saved: path }, () => t.cli.nowUsing(url, path));
  }, reported),
).pipe(Command.withDescription(t.cli.help.login));

export const logout = Command.make(
  "logout",
  {},
  Effect.fn(function* () {
    const { path } = yield* ClientConfig;
    yield* Effect.sync(() => rmSync(path, { force: true }));
    yield* out({ removed: path }, () => t.cli.backToLocal);
  }, reported),
).pipe(Command.withDescription(t.cli.help.logout));

export const serve = Command.make(
  "serve",
  {},
  Effect.fn(function* () {
    // Loaded only for this command: the rest of the CLI never needs the server's modules.
    const { main } = yield* Effect.promise(() => import("@/server/serve"));
    return yield* Effect.mapError(main, (e) => usage(() => e.message));
  }, reported),
).pipe(Command.withDescription(t.cli.help.serve));

export const open = Command.make(
  "open",
  {},
  Effect.fn(function* () {
    const { url } = yield* ClientConfig;
    yield* Effect.sync(() => Bun.spawn(openCommand(process.platform, url)));
  }, reported),
).pipe(Command.withDescription(t.cli.help.open));
