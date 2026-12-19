import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { signInNamed } from "@/mcp/args";

const run = (...argv: string[]) => Effect.runPromiseExit(signInNamed(argv));

describe("which sign-in the stdio server uses", () => {
  test("pad login's own when told nothing", async () => {
    expect(await run()).toEqual(Exit.succeed(undefined));
  });

  test("--token-file names the file", async () => {
    expect(await run("--token-file", "/x/y.json")).toEqual(Exit.succeed({ file: "/x/y.json" }));
  });

  test("--agent names the agent", async () => {
    expect(await run("--agent", "codex")).toEqual(Exit.succeed({ agent: "codex" }));
  });

  test("a name that could leave the folder, or both flags, are refused", async () => {
    expect(Exit.isFailure(await run("--agent", "../x"))).toBe(true);
    expect(Exit.isFailure(await run("--agent", "a", "--token-file", "b"))).toBe(true);
  });
});
