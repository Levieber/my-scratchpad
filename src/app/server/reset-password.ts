// `pad-server reset-password [username]` (docs/self-hosting.md): a reset link for an account nobody
// ranks above, so nobody can make it one in the app. Whoever can run it already holds the database.
import { existsSync } from "node:fs";

import * as Console from "effect/Console";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { Store } from "@/app/storage/store";
import { ServerConfig } from "@/config/server";
import { normalizeUsername, RESET_MINUTES } from "@/modules/access/domain/users";
import { hashOpaqueToken, mintOpaqueToken } from "@/modules/access/server/auth";
import { resetPath } from "@/shared/domain/pages";

import { runServer } from "./serve";

class CommandRefused extends Data.TaggedError("CommandRefused")<{ message: string }> {}
const refused = (message: string) => new CommandRefused({ message });

const resetLink = (username: string | undefined) =>
  Effect.gen(function* () {
    const store = yield* Store;
    const top = yield* store.topUsers;
    if (top.length === 0) return yield* refused("No account has been set up yet.");
    const names = top.map((user) => user.username).join(", ");
    if (username === undefined && top.length > 1)
      return yield* refused(`Say which account: ${names}`);
    const wanted = username === undefined ? top[0]?.username : normalizeUsername(username);
    const user = top.find((one) => one.username === wanted);
    if (!user)
      return yield* refused(
        `This resets only an account nobody ranks above: ${names}. Anyone else gets a link in the app, under Account & access › Members, from someone who ranks above them.`,
      );
    const token = mintOpaqueToken();
    yield* store.createReset({
      user_id: user.id,
      token_hash: hashOpaqueToken(token),
      created_by: null,
    });
    return { username: user.username, path: resetPath(token) };
  });

const resetPassword = (username: string | undefined) =>
  Effect.gen(function* () {
    const { db, port, publicUrl } = yield* ServerConfig;
    // Opening a database that isn't there makes one, and a link to nothing.
    if (!existsSync(db))
      return yield* refused(`No database at ${db}: set PAD_DB to the one the server uses.`);
    const link = yield* resetLink(username).pipe(Effect.provide(Store.layer(db)));
    const origin = Option.getOrElse(publicUrl, () => `http://127.0.0.1:${port}`);
    // Not logged: whoever reads the logs could open it.
    return yield* Console.log(
      `Set a new password for ${link.username} here, once, in the next ${RESET_MINUTES} minutes:\n${new URL(link.path, origin)}`,
    );
  });

/** Runs `server`, or the command its arguments name instead. */
export const runServerOr = <A, E>(server: Effect.Effect<A, E>) => {
  const [command, ...args] = process.argv.slice(2);
  if (command === undefined) {
    runServer(server);
    return;
  }
  const running =
    command === "reset-password" && args.length <= 1
      ? resetPassword(args[0])
      : Effect.fail(refused("usage: reset-password [username], or nothing to start the server"));
  void Effect.runPromise(
    running.pipe(
      Effect.catch((error) =>
        Effect.sync(() => {
          console.error(error.message);
          process.exitCode = 1;
        }),
      ),
    ),
  );
};
