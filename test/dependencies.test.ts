import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  familyOf,
  MISE_REPOS,
  normalizeVersion,
  parseMiseTools,
  parseWorkflowActions,
  TRUSTED_DEPENDENCIES,
  WORKSPACES,
} from "@scripts/report-dependencies";
import { Glob } from "bun";

/**
 * How dependencies are held, checked where a scheduled report or a hand-made upgrade runs into them.
 */
const ROOT = join(import.meta.dir, "..");

type Manifest = {
  packageManager?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  trustedDependencies?: string[];
};

type LockEntry = [
  id: string,
  registry: string,
  info: {
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    bundled?: boolean;
  },
];

const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const manifest = (dir: string): Manifest => JSON.parse(read(join(dir, "package.json")));
const lockfile = (dir: string): { packages: Record<string, LockEntry> } =>
  Bun.JSONC.parse(read(join(dir, "bun.lock"))) as { packages: Record<string, LockEntry> };

const declared = (pkg: Manifest) => ({ ...pkg.dependencies, ...pkg.devDependencies });

/** "@scope/name@1.2.3" → "@scope/name". */
const nameOf = (id: string) => id.slice(0, id.lastIndexOf("@"));

/** "@scope/name" → "@scope", null for unscoped packages. */
const scopeOf = (name: string) => (name.startsWith("@") ? name.slice(0, name.indexOf("/")) : null);

describe.each(WORKSPACES)("%s", (dir) => {
  test("every dependency is pinned to an exact version", () => {
    const ranged = Object.entries(declared(manifest(dir)))
      .filter(([, version]) => !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version))
      .map(([name, version]) => `${name}@${version}`);
    expect(ranged).toEqual([]);
  });

  test("every declared version parses with the report's semver parser and Bun.semver", () => {
    const bad = Object.entries(declared(manifest(dir)))
      .filter(([, version]) => {
        const normalized = normalizeVersion(version);
        if (normalized !== version) return true;
        try {
          return Bun.semver.order(normalized, normalized) !== 0;
        } catch {
          return true;
        }
      })
      .map(([name, version]) => `${name}@${version}`);
    expect(bad).toEqual([]);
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

  // Install scripts run arbitrary code at install time (.agents/skills/dependencies/SKILL.md).
  // Any package added to `trustedDependencies` must be allowlisted in TRUSTED_DEPENDENCIES with
  // what its install script does.
  test("trustedDependencies holds only allowlisted packages", () => {
    const unexpected = (manifest(dir).trustedDependencies ?? []).filter(
      (pkg) => !(pkg in TRUSTED_DEPENDENCIES),
    );
    expect(unexpected).toEqual([]);
  });

  // Multi-package families and tightly coupled pairs (same scope, @types/<pkg>, or 0.x / exact
  // parent-child pins in the lockfile) must share a family in `scripts/report-dependencies.ts`
  // so the report groups them together.
  test("every package family and tightly coupled pair is covered by the report's family list", () => {
    const names = Object.keys(declared(manifest(dir)));
    const declaredSet = new Set(names);
    const { packages } = lockfile(dir);
    const pairs: [string, string][] = [];

    // 1. Same @scope (excluding @types/*, which pairs with its runtime package below).
    const byScope = new Map<string, string[]>();
    for (const name of names) {
      const scope = scopeOf(name);
      if (!scope || scope === "@types") continue;
      const list = byScope.get(scope) ?? [];
      list.push(name);
      byScope.set(scope, list);
      // Pair `@scope/foo` with unscoped `scope` (e.g. `effect` + `@effect/*`, `tailwindcss` + `@tailwindcss/*`).
      const bare = scope.slice(1).split(".")[0]!;
      if (declaredSet.has(bare)) pairs.push([bare, name]);
    }
    for (const members of byScope.values()) {
      for (let i = 1; i < members.length; i++) pairs.push([members[0]!, members[i]!]);
    }

    // 2. `@types/<pkg>` alongside `<pkg>`.
    for (const name of names) {
      if (!name.startsWith("@types/")) continue;
      const runtime = name.slice("@types/".length);
      if (declaredSet.has(runtime)) pairs.push([runtime, name]);
    }

    // 3. Declared package depending or peer-depending on another declared package via a `0.x` or
    // exact range (broad host peer ranges like `react: "^18 || ^19"` are not lockstep families).
    const tight = /^(?:\^0\.|~?0\.|\d+\.\d+\.\d+(?:-[\w.]+)?$)/;
    for (const parent of names) {
      const entry = packages[parent];
      if (!entry) continue;
      const info = entry[2];
      for (const map of [info?.dependencies, info?.peerDependencies]) {
        for (const [dep, range] of Object.entries(map ?? {})) {
          if (declaredSet.has(dep) && tight.test(range)) pairs.push([parent, dep]);
        }
      }
    }

    const uncovered = pairs
      .filter(([a, b]) => {
        const fa = familyOf(a)?.name;
        const fb = familyOf(b)?.name;
        return !fa || fa !== fb;
      })
      .map(([a, b]) => `${a} ↔ ${b}`);
    expect([...new Set(uncovered)]).toEqual([]);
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

test("CI, the image, and @types/bun run the same Bun", () => {
  const pinned = manifest(".").packageManager?.match(/^bun@(.+)$/)?.[1];
  const built = read("Dockerfile").match(/^FROM oven\/bun:(\S+)/m)?.[1];
  const types = declared(manifest("."))["@types/bun"];
  expect(pinned).toBeDefined();
  expect(built).toBe(pinned);
  expect(types).toBe(pinned);
});

test("every tool in mise.toml and every pinned GitHub Action parses and is tracked by the report", () => {
  const tools = parseMiseTools(read("mise.toml"));
  expect(Object.keys(tools).filter((tool) => !(tool in MISE_REPOS))).toEqual([]);
  const badTools = Object.entries(tools)
    .filter(([, version]) => {
      const normalized = normalizeVersion(version);
      return !normalized || Bun.semver.order(normalized, normalized) !== 0;
    })
    .map(([name, version]) => `${name}@${version}`);
  expect(badTools).toEqual([]);

  const workflowDir = join(ROOT, ".github/workflows");
  const workflows = new Map(
    readdirSync(workflowDir)
      .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
      .map((f) => [f, readFileSync(join(workflowDir, f), "utf8")] as const),
  );
  const actions = parseWorkflowActions(workflows);
  expect(actions.length).toBeGreaterThan(0);
  const badActions = actions
    .flatMap((a) => a.versions.map((v) => [a.repo, v] as const))
    .filter(([, version]) => {
      const normalized = normalizeVersion(version);
      return !normalized || Bun.semver.order(normalized, normalized) !== 0;
    })
    .map(([repo, version]) => `${repo}@${version}`);
  expect(badActions).toEqual([]);
});

test("CI's Firefox and WebKit are those of the playwright-core in use", () => {
  const image = read("scripts/in-playwright-image.sh").match(/^image=\S+\/playwright:v([\d.]+)-/m);
  expect(image?.[1]).toBe(declared(manifest("."))["playwright-core"]);
});
