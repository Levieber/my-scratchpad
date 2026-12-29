// Which flags of `pad` can't go together: every command says it, and each pair is run.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";

import { finished } from "@test/cli/support";
import { flagsOf, subcommands } from "@test/pad-commands";
import { ROOT, spawnEnv } from "@test/support";
import type * as Command from "effect/cli/Command";

import { APART } from "@/cli/apart";
import { commands } from "@/cli/commands/all";
import type { Apart } from "@/shared/domain/apart";

let asked = 0;
let server: ReturnType<typeof Bun.serve>;
beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch: () => {
      asked++;
      return Response.json({ error: "internal", message: "asked" }, { status: 500 });
    },
  });
});
afterAll(() => server.stop(true));

const pad = (...args: string[]) =>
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
  const helps = new Map(
    await Promise.all(
      [...new Set(pairs.map(({ command }) => command))].map(
        async (command) => [command, (await pad(...command.split(" "), "--help")).out] as const,
      ),
    ),
  );
  const refused = await Promise.all(
    pairs.map(async (pair) => {
      const { command, flag, other } = pair;
      const answer = await pad(
        ...command.split(" "),
        ...(TAKES_ID.has(command) ? ["any"] : []),
        ...given(command, flag),
        ...given(command, other),
      );
      return { ...pair, ...answer };
    }),
  );
  for (const { command, flag, other, code, out, err } of refused) {
    const pair = `${command}: --${flag} with --${other}`;
    const help = helps.get(command)!.replaceAll(/\s+/g, " ");
    const said = help.slice(help.indexOf(`--${flag} can't go with `));
    expect(said, pair).toStartWith(`--${flag} can't go with `);
    expect(said.split(/; |\. /)[0], pair).toContain(`--${other}`);
    expect([pair, code, out, err]).toEqual([
      pair,
      1,
      "",
      `pad: --${flag} can't go with --${other}: leave one of them out.`,
    ]);
  }
  expect(asked).toBe(0);
});
