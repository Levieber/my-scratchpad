#!/usr/bin/env bun
// `bun run pad <arguments>`: tries the CLI without touching what the person developing it uses. It
// runs from source (or compiled, with --built first), against the local server, with a home and
// configuration of its own: not their notes, sign-in or agents (docs/agents.md).
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { HOME_VARIABLES } from "@/cli/agents/adapters";

const REPO = resolve(import.meta.dir, "..");

// What of the scratchpad's own settings says nothing about whose notes are used.
const KEPT = new Set(["PAD_PORT", "PAD_HOST", "PAD_AUTHOR", "PAD_MODEL", "PAD_RELEASES_API"]);
// Where programs are told to keep their things, in place of the home.
const isElsewhere = (name: string) =>
  /^XDG_\w+_HOME$/.test(name) || (HOME_VARIABLES as readonly string[]).includes(name);

/**
 * The environment `pad` starts with: `env`, in a home of its own. Only for the program started, and
 * never for Bun's command, which a version manager may need the real home to find.
 */
export const ownEnv = (
  env: Record<string, string | undefined>,
): Record<string, string | undefined> => {
  const home = resolve(env["PAD_DEV_HOME"] || join(REPO, ".dev-home"));
  const passed = Object.entries(env).filter(
    ([name]) => !isElsewhere(name) && (!name.startsWith("PAD_") || KEPT.has(name)),
  );
  return {
    ...Object.fromEntries(passed),
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_DATA_HOME: join(home, ".local", "share"),
    XDG_STATE_HOME: join(home, ".local", "state"),
    XDG_CACHE_HOME: join(home, ".cache"),
    // Empty rather than absent: the program would otherwise read them from a .env in its folder.
    PAD_URL: "",
    PAD_TOKEN: "",
    PAD_TOKEN_FILE: "",
    PAD_AGENT: "",
    PAD_DB: "",
    // The daily look for a release asks GitHub, which nobody named.
    PAD_NO_UPDATE_CHECK: "1",
  };
};

/** What to run for the arguments given, and whether it has to be built first. */
export const planOf = (given: readonly string[]) => {
  const built = given[0] === "--built";
  return {
    built,
    command: built
      ? [join(REPO, "dist", "pad"), ...given.slice(1)]
      : // The very Bun this runs on, by its path: the one on the PATH may be a version manager's.
        [process.execPath, "--no-env-file", join(REPO, "src", "cli.ts"), ...given],
  };
};

if (import.meta.main) {
  const { built, command } = planOf(process.argv.slice(2));
  if (built) {
    const build = Bun.spawnSync([process.execPath, "scripts/build.ts", "pad"], {
      cwd: REPO,
      // On stderr: stdout is what `pad` prints, to be piped.
      stdout: 2,
      stderr: "inherit",
    });
    if (!build.success) process.exit(build.exitCode);
  }
  const env = ownEnv(process.env);
  mkdirSync(env["HOME"]!, { recursive: true });
  const pad = Bun.spawn(command, { env, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => pad.kill(signal));
  process.exit(await pad.exited);
}
