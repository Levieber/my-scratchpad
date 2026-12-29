import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  bumpKind,
  compareSemver,
  formatReport,
  hasActionableFindings,
  ISSUE_MARKER,
  ISSUE_TITLE,
  normalizeVersion,
  parseAuditJson,
  parseMiseTools,
  parseWorkflowActions,
  pickNpmUpdate,
  planReportIssue,
  repoUrlOf,
  type ReportData,
} from "@scripts/report-dependencies";

import { parseYaml } from "@/shared/server/yaml";

describe("semver parsing and comparison", () => {
  test("normalizes tags with prefixes and short two-part versions", () => {
    expect(normalizeVersion("bun-v1.5.0")).toBe("1.5.0");
    expect(normalizeVersion("v7.0.1")).toBe("7.0.1");
    expect(normalizeVersion("n9.1", "n")).toBe("9.1.0");
    expect(normalizeVersion("n9.2-dev", "n")).toBe("9.2.0-dev");
    expect(normalizeVersion("1.2.3+build.1")).toBe("1.2.3");
    expect(normalizeVersion("not-a-version")).toBeNull();
  });

  test("orders stable releases above prereleases and compares numeric prerelease segments", () => {
    expect(compareSemver("2.0.0-beta.88", "2.0.0-beta.100")).toBeLessThan(0);
    expect(compareSemver("2.0.0-beta.100", "2.0.0")).toBeLessThan(0);
    expect(compareSemver("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(bumpKind("1.2.3", "2.0.0")).toBe("major");
    expect(bumpKind("1.2.3", "1.3.0")).toBe("minor");
    expect(bumpKind("1.2.3", "1.2.4")).toBe("patch");
    expect(bumpKind("2.0.0-beta.88", "2.0.0-beta.90")).toBe("prerelease");
    expect(bumpKind("7.1.0-rc.4", "7.1.0")).toBe("release");
  });
});

describe("pickNpmUpdate", () => {
  const now = Date.parse("2026-12-29T10:00:00Z");

  test("holds back releases younger than the cooldown while surfacing the latest mature version", () => {
    const picked = pickNpmUpdate(
      "lucide-react",
      "1.94.0",
      {
        "dist-tags": { latest: "1.96.0" },
        time: {
          "1.94.0": "2026-11-01T00:00:00Z",
          "1.95.0": "2026-12-15T00:00:00Z",
          "1.96.0": "2026-12-27T00:00:00Z",
        },
        versions: { "1.94.0": {}, "1.95.0": {}, "1.96.0": {} },
        repository: { url: "git+https://github.com/lucide-icons/lucide.git" },
      },
      now,
      7,
    );
    expect(picked.ready).toBe("1.95.0");
    expect(picked.bump).toBe("minor");
    expect(picked.cooling).toEqual({ version: "1.96.0", publishedAt: "2026-12-27" });
    expect(picked.url).toBe("https://github.com/lucide-icons/lucide");
  });

  test("ignores prereleases for stable pins, and tracks same-channel numeric prereleases for beta pins", () => {
    const packument = {
      "dist-tags": { latest: "2.0.0-beta.90" },
      time: {
        "1.9.0": "2026-10-01T00:00:00Z",
        "2.0.0-beta.88": "2026-12-01T00:00:00Z",
        "2.0.0-beta.90": "2026-12-15T00:00:00Z",
        "2.0.0-beta.test-export-fix-4": "2026-12-16T00:00:00Z",
        "2.0.0-alpha.1": "2026-12-16T00:00:00Z",
      },
      versions: {
        "1.9.0": {},
        "2.0.0-beta.88": {},
        "2.0.0-beta.90": {},
        "2.0.0-beta.test-export-fix-4": {},
        "2.0.0-alpha.1": {},
      },
    };
    expect(pickNpmUpdate("alchemy", "1.9.0", packument, now, 7).ready).toBeNull();
    expect(pickNpmUpdate("alchemy", "2.0.0-beta.88", packument, now, 7).ready).toBe(
      "2.0.0-beta.90",
    );
  });

  test("handles prerelease graduation (rc -> stable, beta -> rc) and multi-part dev prereleases", () => {
    const rcToStable = pickNpmUpdate(
      "tsrs",
      "7.1.0-rc.4",
      {
        "dist-tags": { latest: "7.1.0" },
        time: { "7.1.0-rc.4": "2026-12-01T00:00:00Z", "7.1.0": "2026-12-15T00:00:00Z" },
        versions: { "7.1.0-rc.4": {}, "7.1.0": {} },
      },
      now,
      7,
    );
    expect(rcToStable.ready).toBe("7.1.0");
    expect(rcToStable.bump).toBe("release");

    const betaToRc = pickNpmUpdate(
      "pkg",
      "2.0.0-beta.88",
      {
        "dist-tags": { latest: "1.9.0" },
        time: { "2.0.0-beta.88": "2026-12-01T00:00:00Z", "2.0.0-rc.1": "2026-12-15T00:00:00Z" },
        versions: { "2.0.0-beta.88": {}, "2.0.0-rc.1": {} },
      },
      now,
      7,
    );
    expect(betaToRc.ready).toBe("2.0.0-rc.1");

    const multiPartDev = pickNpmUpdate(
      "ts",
      "7.0.0-dev.20261201.1",
      {
        "dist-tags": { latest: "6.0.0" },
        time: {
          "7.0.0-dev.20261201.1": "2026-12-01T00:00:00Z",
          "7.0.0-dev.20261215.2": "2026-12-15T00:00:00Z",
        },
        versions: { "7.0.0-dev.20261201.1": {}, "7.0.0-dev.20261215.2": {} },
      },
      now,
      7,
    );
    expect(multiPartDev.ready).toBe("7.0.0-dev.20261215.2");
  });

  test("normalizes git and ssh repository URLs and falls back to npmjs", () => {
    expect(repoUrlOf("x", { repository: "git+ssh://git@github.com/org/repo.git" })).toBe(
      "https://github.com/org/repo",
    );
    expect(repoUrlOf("@scope/pkg", {})).toBe("https://www.npmjs.com/package/%40scope%2Fpkg");
  });
});

describe("parsers", () => {
  test("parses bun audit JSON output", () => {
    expect(parseAuditJson(".", "{}")).toEqual([]);
    expect(
      parseAuditJson(
        ".",
        JSON.stringify({
          foo: [
            {
              severity: "high",
              title: "Bad thing",
              url: "https://ghsa/1",
              vulnerable_versions: "<2.0.0",
            },
          ],
        }),
      ),
    ).toEqual([
      {
        workspace: ".",
        pkg: "foo",
        severity: "high",
        title: "Bad thing",
        url: "https://ghsa/1",
        vulnerable: "<2.0.0",
      },
    ]);
  });

  test("parses mise.toml tools", () => {
    expect(parseMiseTools('[tools]\nactionlint = "1.7.12"\nzizmor = "1.33.1"\n')).toEqual({
      actionlint: "1.7.12",
      zizmor: "1.33.1",
    });
  });

  test("extracts deduplicated pinned GitHub Actions including subpath actions", () => {
    const workflows = new Map([
      [
        "ci.yml",
        [
          "      - uses: actions/cache/restore@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0",
          "      - uses: actions/cache/save@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0",
          "      - uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0",
        ].join("\n"),
      ],
    ]);
    expect(parseWorkflowActions(workflows)).toEqual([
      { repo: "actions/cache", versions: ["6.1.0"], files: ["ci.yml"] },
      { repo: "oven-sh/setup-bun", versions: ["2.2.0"], files: ["ci.yml"] },
    ]);
  });
});

describe("rolling issue planning and formatting", () => {
  test("edits an existing report issue, creates when findings exist, and skips when clean", () => {
    expect(planReportIssue([], false)).toEqual({ kind: "skip" });
    expect(planReportIssue([], true)).toEqual({ kind: "create" });
    expect(
      planReportIssue([{ number: 77, title: ISSUE_TITLE, body: `${ISSUE_MARKER}\nold` }], false),
    ).toEqual({ kind: "edit", issueNumber: 77 });
  });

  test("formats advisories, grouped packages, coupled notes, mise tools, and actions", () => {
    const data: ReportData = {
      generatedAt: "2026-12-29T10:00:00Z",
      commit: "abcdef1234567",
      runUrl: "https://github.com/Levieber/my-scratchpad/actions/runs/42",
      cooldownDays: 7,
      audits: [],
      packages: [
        {
          workspace: ".",
          name: "playwright-core",
          section: "devDependencies",
          current: "1.66.1",
          ready: "1.67.0",
          cooling: null,
          bump: "minor",
          family: null,
          url: "https://github.com/microsoft/playwright",
        },
        {
          workspace: ".",
          name: "effect",
          section: "dependencies",
          current: "4.2.2",
          ready: "4.3.0",
          cooling: null,
          bump: "minor",
          family: "effect",
          url: "https://github.com/Effect-TS/effect",
        },
      ],
      bun: { name: "bun", repo: "oven-sh/bun", current: "1.5.0", ready: null, cooling: null },
      miseTools: [
        {
          name: "hadolint",
          repo: "hadolint/hadolint",
          current: "2.17.0",
          ready: null,
          cooling: { version: "2.18.0", publishedAt: "2026-12-28" },
        },
      ],
      actions: [],
      warnings: [],
    };
    expect(hasActionableFindings(data)).toBe(true);
    const md = formatReport(data);
    expect(md).toStartWith(ISSUE_MARKER);
    expect(md).toContain("scripts/in-playwright-image.sh");
    expect(md).toContain("bun run vendor:effect");
    expect(md).toContain("2.18.0");
    expect(md).toContain("cooling (2026-12-28)");
  });
});

describe("dependencies workflow", () => {
  test("runs on a monthly schedule and workflow_dispatch with minimal job-scoped permissions", () => {
    const workflowPath = join(import.meta.dir, "..", "..", ".github/workflows/dependencies.yml");
    const workflow = parseYaml(readFileSync(workflowPath, "utf8")) as {
      on: { schedule?: Array<{ cron: string }>; workflow_dispatch?: unknown };
      permissions?: Record<string, string>;
      jobs: { report: { permissions?: Record<string, string> } };
    };
    expect(workflow.on.schedule?.length).toBeGreaterThan(0);
    expect(workflow.on.workflow_dispatch).toBeDefined();
    expect(workflow.permissions).toEqual({});
    expect(workflow.jobs.report.permissions).toEqual({ contents: "read", issues: "write" });
  });
});
