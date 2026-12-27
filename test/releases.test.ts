import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "@test/support";

import { RELEASE_ASSETS, RELEASE_REPO, RELEASE_WORKFLOW } from "@/shared/domain/release";
import { parseYaml } from "@/shared/server/yaml";

// The release machinery spread over files that must agree (docs/releases.md): the workflow that
// builds and signs, the release-please config that writes the changelog, and what `pad update`
// expects to find (src/shared/domain/release.ts).
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const pkg = JSON.parse(read("package.json"));
const workflow = parseYaml(read(RELEASE_WORKFLOW)) as {
  jobs: Record<string, { permissions?: Record<string, string>; strategy?: any; steps: any[] }>;
};
const root = JSON.parse(read("release-please-config.json"));
const config = root.packages["."];

describe("releases", () => {
  test("pad update looks for the repository and the workflow that exist", () => {
    expect(pkg.repository).toBe(`github:${RELEASE_REPO}`);
    expect(existsSync(join(ROOT, RELEASE_WORKFLOW))).toBe(true);
  });

  test("the workflow builds every system's file, then signs them with SHA256SUMS", () => {
    const built: string[] = workflow.jobs["build"]!.strategy.matrix.include.map(
      (m: { asset: string }) => m.asset,
    );
    expect([...built, "SHA256SUMS"].toSorted()).toEqual([...RELEASE_ASSETS].toSorted());
    const publish = workflow.jobs["publish"]!;
    expect(publish.permissions).toMatchObject({ "id-token": "write", attestations: "write" });
    expect(publish.steps.some((s) => String(s.uses).startsWith("actions/attest@"))).toBe(true);
  });

  test("every merge refreshes the release pull request, or its checks are of an older `main`", () => {
    // Read at the root only: under a package, release-please ignores it without a word.
    expect(root["always-update"]).toBe(true);
  });

  test("a binary is run before publishing: the release is published only after every build", () => {
    const { build, publish } = workflow.jobs as Record<string, any>;
    expect(build.steps.some((s: { run?: string }) => s.run?.includes("smoke-release.ts"))).toBe(
      true,
    );
    expect(publish.needs).toContain("build");
    // Drafted by release-please, published by this workflow once the files are signed.
    expect(config.draft).toBe(true);
    expect(read(RELEASE_WORKFLOW)).toContain("--draft=false");
  });

  test("the changelog holds what to do after updating, features, fixes and performance, and nothing else", () => {
    const visible = config["changelog-sections"]
      .filter((s: { hidden?: boolean }) => !s.hidden)
      .map((s: { type: string }) => s.type);
    expect(visible).toEqual(["upgrade", "feat", "fix", "perf"]);
    const hidden = config["changelog-sections"]
      .filter((s: { hidden?: boolean }) => s.hidden)
      .map((s: { type: string }) => s.type);
    expect(hidden.toSorted()).toEqual(["build", "chore", "ci", "docs", "refactor", "test"]);
  });

  test("release-please starts from the version in package.json", () => {
    expect(JSON.parse(read(".release-please-manifest.json"))["."]).toBe(pkg.version);
  });
});
