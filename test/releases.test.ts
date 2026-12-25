import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ROOT } from "@test/support";

import { RELEASE_ASSETS, RELEASE_REPO, RELEASE_WORKFLOW } from "@/shared/domain/release";

// The release machinery spread over files that must agree (docs/releases.md): the workflow that
// builds and signs, the release-please config that writes the changelog, and what `pad update`
// expects to find (src/shared/domain/release.ts).
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const pkg = JSON.parse(read("package.json"));
const workflow = Bun.YAML.parse(read(RELEASE_WORKFLOW)) as {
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

  test("published, what to do after updating links no commit, and every other line keeps its own", () => {
    const link = (sha: string) => ` ([${sha}](https://github.com/o/r/commit/${sha}))`;
    const notes = (upgrade: string) =>
      `## 0.2.0\n\n\n### After updating\n\n* run \`pad login\` (once)${upgrade}\n* restart it${upgrade}\n\n\n### Features\n\n* new${link("abc1234")}\n`;
    const dir = mkdtempSync(join(tmpdir(), "pad-publish-"));
    try {
      // Stands in for GitHub: hands out the draft's notes, and keeps what it is told.
      writeFileSync(join(dir, "body"), notes(link("2248aaa")));
      writeFileSync(
        join(dir, "gh"),
        '#!/bin/sh\necho "$*" >> calls\n[ "$2" != view ] || cat body\n',
      );
      chmodSync(join(dir, "gh"), 0o755);
      const publish = workflow.jobs["publish"]!.steps.find((s) => s.name === "Publish");
      const { status } = spawnSync("bash", ["-e", "-c", publish.run], {
        cwd: dir,
        env: { ...process.env, PATH: `${dir}:${process.env["PATH"]}`, TAG: "v0.2.0" },
      });
      expect(status).toBe(0);
      expect(readFileSync(join(dir, "notes.md"), "utf8")).toBe(notes(""));
      expect(readFileSync(join(dir, "calls"), "utf8")).toEndWith(
        "release edit v0.2.0 --notes-file notes.md --draft=false\n",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("release-please starts from the version in package.json", () => {
    expect(JSON.parse(read(".release-please-manifest.json"))["."]).toBe(pkg.version);
  });
});
