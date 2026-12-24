#!/usr/bin/env bun
// Writes the Raycast extension as the Store takes it: a folder that holds everything it needs, with
// its source readable, an npm lockfile, and Raycast's own checks and build passing.
//
//   bun run build:raycast [<folder>]    # dist/raycast-store/ unless named; replaced whole
//
// The extension here imports what it shares with the other clients from src/. A submission has only
// its own folder, so the files it reaches are copied under src/scratchpad/, where `@/` then points:
// no import is rewritten. npm runs here only for its lockfile, which Raycast's CI installs from, and
// Node because `ray` needs it. ESLint and Prettier stay out, so `ray lint` skips them: `bun run lint`
// holds Raycast's rules (.oxlintrc.json) and the format.
import { existsSync } from "node:fs";
import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, join, normalize, relative, resolve } from "node:path";

import rootPackage from "@package";

const ROOT = join(import.meta.dir, "..");
const APP = "integrations/apps/raycast";
/** Where the copy keeps what comes from the repository's src/. */
const SHARED = "src/scratchpad";

const SCRIPTS = {
  build: "ray build",
  dev: "ray develop",
  lint: "ray lint",
  publish: "npx @raycast/api@latest publish",
};

/** Copied as they are; metadata/ holds the Store's screenshots, once someone takes them. */
const FILES = ["assets", "metadata", "README.md", "CHANGELOG.md"];

/** What a module imports, types included: the copy is type-checked too. */
export const importsOf = (source: string) =>
  [...source.matchAll(/^(?:import|export)\s(?:[^;"=]*\sfrom\s)?"([^"]+)";/gm)].map((m) => m[1]!);

/** The repository file a module's import names, or undefined for a package's. */
function fileOf(specifier: string, from: string) {
  const base = specifier.startsWith("@/")
    ? join("src", specifier.slice(2))
    : specifier.startsWith("@integrations/")
      ? specifier.slice(1)
      : specifier.startsWith(".")
        ? normalize(join(dirname(from), specifier))
        : undefined;
  if (base === undefined) return undefined;
  const found = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(
    (path) => /\.\w+$/.test(path) && existsSync(join(ROOT, path)),
  );
  if (!found) throw new Error(`${from} imports ${specifier}, which is no file here`);
  return found;
}

/** Every file the extension reaches from its commands and widget, and every package they import. */
export async function reached() {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = async (file: string): Promise<void> => {
    if (files.has(file)) return;
    files.add(file);
    for (const specifier of importsOf(await Bun.file(join(ROOT, file)).text())) {
      const next = fileOf(specifier, file);
      if (next) await visit(next);
      else if (!specifier.startsWith("node:"))
        packages.add(/^(?:@[^/]+\/)?[^/]+/.exec(specifier)![0]);
    }
  };
  for await (const file of new Bun.Glob("src/**/*.{ts,tsx}").scan(join(ROOT, APP)))
    await visit(join(APP, file));
  return { files: [...files].toSorted(), packages: [...packages].toSorted() };
}

/** Where a repository file goes in the copy. */
export const placeOf = (file: string) =>
  file.startsWith(`${APP}/`) ? relative(APP, file) : join(SHARED, relative("src", file));

/** The packages the copy declares: the extension's, and those the shared files bring along. */
export function dependenciesOf(packages: string[], own: Record<string, string>) {
  const root: Record<string, string> = rootPackage.dependencies;
  const added = packages
    // @raycast/api brings React, in the version Raycast runs.
    .filter((name) => !(name in own) && name !== "react")
    .map((name) => {
      if (!root[name]) throw new Error(`No package.json here says which ${name} to use`);
      return [name, root[name]] as const;
    });
  return Object.fromEntries(
    [...Object.entries(own), ...added].toSorted(([a], [b]) => a.localeCompare(b)),
  );
}

async function run(folder: string, ...command: string[]) {
  console.log(`$ ${command.join(" ")}`);
  const code = await Bun.spawn(command, { cwd: folder, stdio: ["ignore", "inherit", "inherit"] })
    .exited;
  if (code !== 0) throw new Error(`${command.join(" ")} failed (${code})`);
}

async function write(folder: string) {
  const json = (name: string, value: unknown) =>
    Bun.write(join(folder, name), `${JSON.stringify(value, null, 2)}\n`);

  const { files, packages } = await reached();
  for (const file of files) {
    const to = join(folder, placeOf(file));
    await mkdir(dirname(to), { recursive: true });
    await cp(join(ROOT, file), to);
  }
  for (const name of FILES)
    if (existsSync(join(ROOT, APP, name)))
      await cp(join(ROOT, APP, name), join(folder, name), { recursive: true });

  const {
    private: _,
    devDependencies,
    ...held
  } = await Bun.file(join(ROOT, APP, "package.json")).json();
  await json("package.json", {
    ...held,
    scripts: SCRIPTS,
    dependencies: dependenciesOf(packages, held.dependencies),
    // The type check alone: the lint plugin would bring ESLint in.
    devDependencies: { typescript: devDependencies.typescript },
  });

  const tsconfig = await Bun.file(join(ROOT, APP, "tsconfig.json")).json();
  await json("tsconfig.json", {
    ...tsconfig,
    include: ["src/**/*", "raycast-env.d.ts"],
    compilerOptions: {
      ...tsconfig.compilerOptions,
      paths: { "@/*": [`./${SHARED}/*`], [`@${APP}/*`]: ["./*"] },
    },
  });
  await Bun.write(join(folder, ".gitignore"), "/node_modules\n/dist\nraycast-env.d.ts\n");
  return files.length;
}

/** Marks a folder as this script's, so it never replaces one it didn't write. */
const isOurs = async (folder: string) => {
  const held = Bun.file(join(folder, "package.json"));
  return (await held.exists()) && (await held.json()).name === "scratchy";
};

if (import.meta.main) {
  const folder = resolve(process.argv[2] ?? join(ROOT, "dist/raycast-store"));
  if (folder === join(ROOT, APP)) throw new Error("That is the extension itself, not a copy of it");
  if (existsSync(folder)) {
    if (!(await isOurs(folder))) throw new Error(`${folder} holds something else: name another`);
    await rm(folder, { recursive: true });
  }
  const count = await write(folder);
  // A day old at least, as bunfig.toml asks of every package here.
  const before = new Date(Date.now() - 86_400_000).toISOString();
  await run(
    folder,
    "npm",
    "install",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    `--before=${before}`,
  );
  await run(folder, "npm", "run", "lint", "--", "--non-interactive");
  await run(folder, "npm", "run", "build", "--", "--non-interactive", "--output", "dist");
  console.log(`\n${count} source files, checked and built, in ${folder}`);
}
