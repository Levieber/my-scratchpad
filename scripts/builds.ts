// What each build bundles and how, apart from the CLI that runs them (build.ts), so a test can
// build the PWA exactly as it ships.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { BuildConfig } from "bun";

import type { Build } from "@/shared/domain/build";

import tailwind from "./tailwind";

const { repository } = JSON.parse(
  readFileSync(join(import.meta.dir, "..", "package.json"), "utf8"),
);

/**
 * The checkout's commit. Null in the image's build stage, which has neither git nor a .git: there
 * Railway names the commit. Spawning a program that isn't installed throws, rather than failing.
 */
export const gitHead = (git = "git") => {
  try {
    const run = Bun.spawnSync([git, "rev-parse", "HEAD"], { stderr: "ignore" });
    return run.success ? run.stdout.toString().trim() || null : null;
  } catch {
    return null;
  }
};

// "github:owner/name", as package.json says it.
const repoUrl = (named: string) =>
  named.startsWith("github:") ? `https://github.com/${named.slice(7)}` : null;

/**
 * What a build says it is (src/shared/domain/build.ts): the commit Railway builds, else PAD_COMMIT, else
 * the checkout's; dev when none is known.
 */
export const buildInfo = (
  env: Record<string, string | undefined> = process.env,
  now = new Date(),
  head: () => string | null = gitHead,
): Build => ({
  commit: env["RAILWAY_GIT_COMMIT_SHA"] || env["PAD_COMMIT"] || head() || "dev",
  built_at: now.toISOString(),
  bun: Bun.version,
  repo: repoUrl(String(repository)),
});

// NODE_ENV: React, and the PWA's own check for Query's devtools (app/ui/app.tsx), read it to drop
// their development builds; the server's own config reads it at run time, where it is set anyway.
// PAD_BUILD: what the build is, for the server's health and the PWA's footer and Settings.
const production = (build: Build) => ({
  "process.env.NODE_ENV": '"production"',
  PAD_BUILD: JSON.stringify(build),
});

/** The PWA alone, in chunks: what each `React.lazy` boundary loads is fetched when it is needed. */
export const web = (outdir: string, build = buildInfo()) =>
  ({
    entrypoints: ["src/app/ui/index.html"],
    outdir,
    // Absolute, so a page's address never changes where its files are looked for.
    publicPath: "/",
    minify: true,
    splitting: true,
    // Fold tiny side-effect-free chunks into a shared chunk so the browser fetches fewer files.
    minChunkSize: 16384,
    plugins: [tailwind],
    define: production(build),
  }) satisfies BuildConfig;

/**
 * One executable with the PWA it serves bundled in. `trim` drops unused runtime subsystems on every
 * executable; `aot` compiles application code ahead of time (incompatible with `bytecode`), but is
 * disabled when `splitting` is on because Bun 1.5.0 drops the shared helper chunk referenced by
 * eager imports in the embedded PWA. `split` chunks the PWA, at the cost of the server's own code
 * being chunked too (a larger file, not more memory); `pad` stays one piece, since it starts on
 * every command. `dotenv` has it read a .env in the folder it starts in: for a server, whose
 * folder is its own.
 */
export const executable = (
  entry: string,
  outfile: string,
  { split = false, dotenv = false, aot = true, build = buildInfo() } = {},
) =>
  ({
    entrypoints: [entry],
    // The folder it is started in is somebody's project: a bunfig.toml there would have its
    // `preload` run inside this program, and print on the stdout `pad mcp` speaks the protocol on.
    // `trim` + `aot` require bytecode: false; keep `aot` off when `split` is enabled (see above).
    compile: {
      outfile,
      autoloadBunfig: false,
      autoloadDotenv: dotenv,
      trim: true,
      aot: aot && !split,
    },
    // Optional peer deps inside sigstore's transitive tree (debug, proxy-agent-negotiate); left
    // external so AOT emits no unresolved-module warnings for packages that are never installed.
    external: ["supports-color", "kerberos"],
    minify: true,
    format: "esm",
    splitting: split,
    plugins: [tailwind],
    define: { ...production(build), PAD_COMPILED: "true" },
  }) satisfies BuildConfig;
