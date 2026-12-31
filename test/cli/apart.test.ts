// Which flags of `pad` can't go together: every command says it, and each pair is run.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { format } from "node:util";

import * as BunServices from "@effect/platform-bun/BunServices";
import { finished } from "@test/cli/support";
import { flagsOf, subcommands } from "@test/pad-commands";
import { ROOT, spawnEnv } from "@test/support";
import * as CliOutput from "effect/cli/CliOutput";
import * as Command from "effect/cli/Command";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { APART } from "@/cli/apart";
import { commands } from "@/cli/commands/all";
import { pad as root } from "@/cli/root";
import { Client } from "@/client/client";
import { ClientConfig } from "@/config/client";
import type { Apart } from "@/shared/domain/apart";
import { VERSION } from "@/shared/domain/version";

type AnyCommand = Command.Command<
  string,
  unknown,
  object,
  unknown,
  Client | ClientConfig | Command.CommandContext<"pad"> | Command.Environment
>;

let asked = 0;
let server: ReturnType<typeof Bun.serve>;
let runInProcess: (
  args: readonly string[],
  captured: Console.Console,
) => Effect.Effect<void, unknown>;
beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch: () => {
      asked++;
      return Response.json({ error: "internal", message: "asked" }, { status: 500 });
    },
  });
  const config = Layer.succeed(ClientConfig, {
    path: "/nonexistent/config.json",
    url: server.url.origin,
    token: Option.none(),
    tokenInEnv: false,
    signIn: `pad login ${server.url.origin}`,
    oauth: Option.none(),
    profile: Option.none(),
    otherUrl: Option.none(),
  });
  const withClient = Command.provide(
    Layer.merge(Client.layer("pad", { author: "human" }, config), config),
  );
  const app = root.pipe(
    Command.withSubcommands(commands.map((command) => withClient(command as AnyCommand))),
  );
  const layer = Layer.merge(
    BunServices.layer,
    CliOutput.layer(CliOutput.defaultFormatter({ colors: false })),
  );
  runInProcess = (args, captured) =>
    Command.runWith(app, { version: VERSION })(args).pipe(
      Effect.provideService(Console.Console, captured),
      Effect.provide(layer),
    );
});
afterAll(() => server.stop(true));

const pad = async (...args: string[]) => {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const captured: Console.Console = Object.assign(Object.create(console), {
    log: (...items: unknown[]) => void stdout.push(format(...items)),
    error: (...items: unknown[]) => void stderr.push(format(...items)),
  });
  const prior = process.exitCode;
  process.exitCode = 0;
  try {
    await Effect.runPromise(runInProcess(args, captured));
    const code = process.exitCode;
    return { code, out: stdout.join("\n").trim(), err: stderr.join("\n").trim() };
  } finally {
    process.exitCode = prior;
  }
};

const spawned = (...args: string[]) =>
  finished(
    Bun.spawn([process.execPath, join(ROOT, "src/cli.ts"), ...args], {
      env: spawnEnv({
        PAD_URL: server.url.origin,
        PAD_NO_UPDATE_CHECK: "1",
        XDG_CONFIG_HOME: "/nonexistent",
      }),
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    }),
  );

const declared: [string, Apart][] = Object.entries(APART);

test("each flag of a command says which others it can't go with, if any", () => {
  const several = (level: readonly Command.Command.Any[], path = ""): [string, string[]][] =>
    level.flatMap((command) => {
      const name = `${path}${command.name}`;
      const flags = flagsOf(command);
      return [
        ...(flags.length > 1 ? [[name, flags.toSorted()] as [string, string[]]] : []),
        ...several(subcommands(command), `${name} `),
      ];
    });
  expect(
    Object.fromEntries(declared.map(([name, apart]) => [name, Object.keys(apart).toSorted()])),
    "Say it in src/cli/apart.ts",
  ).toEqual(Object.fromEntries(several(commands)));
  for (const [name, apart] of declared)
    for (const [flag, others] of Object.entries(apart))
      for (const other of others) {
        expect(Object.keys(apart), `${name}: --${flag}`).toContain(other);
        expect(other, `${name}: --${flag}`).not.toBe(flag);
      }
});

/** What each flag that can't go with another is given, and what its command takes besides. */
const VALUES: Record<string, string[]> = {
  "add-tag": ["--add-tag", "b"],
  address: ["--address", "private"],
  body: ["--body"],
  "set body": ["--body", "text"],
  file: ["--file", "/nonexistent"],
  formula: ["--formula", "Double = amount * 2"],
  from: ["--from", "1"],
  input: ["--input", "rate=2"],
  limit: ["--limit", "5"],
  lines: ["--lines", "2"],
  note: ["--note", "any"],
  offset: ["--offset", "5"],
  "remove-tag": ["--remove-tag", "b"],
  rev: ["--rev", "1"],
  section: ["--section", "May"],
  since: ["--since", "2026-01-01T00:00:00Z"],
  sort: ["--sort", "title"],
  tag: ["--tag", "a"],
  tz: ["--tz", "UTC"],
};
const TAKES_ID = new Set(["show", "set", "share", "diff"]);

test("flags that can't go together are in the command's help, and refused by name before anything is asked", async () => {
  const pairs = declared.flatMap(([command, apart]) =>
    Object.entries(apart).flatMap(([flag, others]) =>
      others.map((other) => ({ command, flag, other })),
    ),
  );
  expect(pairs.length).toBeGreaterThan(0);
  const given = (command: string, flag: string) =>
    VALUES[`${command} ${flag}`] ?? VALUES[flag] ?? [`--${flag}`];
  const helps = new Map<string, string>();
  for (const name of new Set(pairs.map((pair) => pair.command)))
    helps.set(name, (await pad(...name.split(" "), "--help")).out);
  const argsOf = ({ command, flag, other }: (typeof pairs)[number]) => [
    ...command.split(" "),
    ...(TAKES_ID.has(command) ? ["any"] : []),
    ...given(command, flag),
    ...given(command, other),
  ];
  for (const pair of pairs) {
    const { command, flag, other } = pair;
    const { code, out, err } = await pad(...argsOf(pair));
    const label = `${command}: --${flag} with --${other}`;
    const help = helps.get(command)!.replaceAll(/\s+/g, " ");
    const said = help.slice(help.indexOf(`--${flag} can't go with `));
    expect(said, label).toStartWith(`--${flag} can't go with `);
    expect(said.split(/; |\. /)[0], label).toContain(`--${other}`);
    expect([label, code, out, err]).toEqual([
      label,
      1,
      "",
      `pad: --${flag} can't go with --${other}: leave one of them out.`,
    ]);
  }
  // One real process holds src/cli.ts's wiring end to end without spawning a process for every pair.
  const first = pairs[0]!;
  expect(await spawned(...argsOf(first))).toMatchObject({
    code: 1,
    raw: "",
    err: `pad: --${first.flag} can't go with --${first.other}: leave one of them out.`,
  });
  expect(asked).toBe(0);
});
