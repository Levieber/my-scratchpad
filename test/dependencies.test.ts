import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

/**
 * How dependencies are held, checked where a Dependabot pull request or a hand-made upgrade runs
 * into them. Each rule's reason is in .agents/skills/dependencies/SKILL.md.
 */
const ROOT = join(import.meta.dir, "..");

type Manifest = {
  packageManager?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

type LockEntry = [
  id: string,
  registry: string,
  info: { peerDependencies?: Record<string, string>; bundled?: boolean },
];

const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const manifest = (dir: string): Manifest => JSON.parse(read(join(dir, "package.json")));
const lockfile = (dir: string): { packages: Record<string, LockEntry> } =>
  Bun.JSONC.parse(read(join(dir, "bun.lock"))) as { packages: Record<string, LockEntry> };

const declared = (pkg: Manifest) => ({ ...pkg.dependencies, ...pkg.devDependencies });

/** "@scope/name@1.2.3" → "@scope/name". */
const nameOf = (id: string) => id.slice(0, id.lastIndexOf("@"));

describe.each([".", ".infra", "integrations/apps/raycast"])("%s", (dir) => {
  test("every dependency is pinned to an exact version", () => {
    const ranged = Object.entries(declared(manifest(dir)))
      .filter(([, version]) => !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version))
      .map(([name, version]) => `${name}@${version}`);
    expect(ranged).toEqual([]);
  });

  // A family member bumped alone leaves a second copy of what the family shares, nested under the
  // member that asked for it. Two copies of effect or react split state and types between them;
  // the type error that follows lands far from the cause. A key holding a "/" past the package's
  // own scope is such a nested copy.
  test("the lockfile holds one copy of each dependency and each shared peer", () => {
    const { packages } = lockfile(dir);
    const entries = Object.entries(packages);
    const peers = entries.flatMap(([, [, , info]]) => Object.keys(info?.peerDependencies ?? {}));
    const shared = new Set([...Object.keys(declared(manifest(dir))), ...peers]);

    const duplicated = entries
      .filter(([key, [id, , info]]) => key !== nameOf(id) && !info?.bundled)
      .filter(([, [id]]) => shared.has(nameOf(id)))
      .map(([key, [id]]) => `${key} → ${id}`);
    expect(duplicated).toEqual([]);
  });
});

describe("the vendored source of Effect", () => {
  test("is the packages in use, at their versions: else run `bun run vendor:effect`", () => {
    const used = Object.entries(declared(manifest(".")))
      .filter(([name]) => name === "effect" || name.startsWith("@effect/"))
      .map(([name, version]) => `${name}@${version}`);
    expect(read("repos/effect/VERSION").trim().split("\n")).toEqual(used.toSorted());
  });

  test("holds no manifest or lockfile, which GitHub would take for ours", () => {
    const names =
      /(?:^|\/)(?:package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/;
    const files = [...new Glob("repos/**/*").scanSync({ cwd: ROOT, dot: true })];
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((file) => names.test(file))).toEqual([]);
  });
});

test("CI and the image run the same Bun", () => {
  const pinned = manifest(".").packageManager?.match(/^bun@(.+)$/)?.[1];
  const built = read("Dockerfile").match(/^FROM oven\/bun:(\S+)/m)?.[1];
  expect(pinned).toBeDefined();
  expect(built).toBe(pinned);
});

test("CI runs WebKit in the image of the playwright-core in use", () => {
  const version = declared(manifest("."))["playwright-core"];
  const images = ["ci", "flakes"].map(
    (name) =>
      read(`.github/workflows/${name}.yml`).match(/mcr\.microsoft\.com\/playwright:\S+/g) ?? [],
  );
  // Playwright's own WebKit is tied to its version: another image has none that it can open.
  expect(images[0]).toEqual([
    expect.stringMatching(new RegExp(`:v${RegExp.escape(version!)}-\\w+@sha256:[0-9a-f]{64}$`)),
  ]);
  expect(images[1]).toEqual(images[0]);
});
