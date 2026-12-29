#!/usr/bin/env bun
// Collects outdated packages, coupled pins, mise tools, GitHub Actions, and `bun audit` findings
// into one rolling GitHub issue (`Dependency report`). Keeps upgrades human/agent-reviewed per
// `.agents/skills/dependencies/SKILL.md` instead of opening failing bot PRs.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { readToml } from "@/shared/domain/toml";

export const WORKSPACES = [".", ".infra", "integrations/apps/raycast"] as const;
export type Workspace = (typeof WORKSPACES)[number];

// Wait 7 days after publish before recommending a version (longer than bunfig.toml's 1-day
// minimumReleaseAge) so short-lived compromised or immediately-yanked releases don't hit the report.
export const COOLDOWN_DAYS = 7;
export const ISSUE_TITLE = "Dependency report";
export const ISSUE_MARKER = "<!-- dependency-report -->";

export type Family = {
  readonly name: string;
  readonly patterns: readonly string[];
  readonly note?: string;
};

/**
 * Package families released or constrained together. Listed here as the single source of truth
 * shared by the report and `test/dependencies.test.ts` (which fails if a multi-package family or
 * tightly coupled pair isn't covered).
 */
export const FAMILIES: readonly Family[] = [
  {
    name: "knip",
    patterns: ["knip", "oxc-parser"],
    note: "Keep `oxc-parser` within `knip`'s `^0.x` range.",
  },
  {
    name: "effect",
    patterns: ["effect", "@effect/*"],
    note: "Run `bun run vendor:effect` in the same commit.",
  },
  {
    name: "react",
    patterns: ["react", "react-dom", "@types/react", "@types/react-dom"],
  },
  {
    name: "tanstack",
    patterns: ["@tanstack/*"],
  },
  {
    name: "tailwind",
    patterns: ["tailwindcss", "@tailwindcss/*"],
  },
  {
    name: "alchemy",
    patterns: ["alchemy", "@alchemy.run/*"],
    note: "Check `@effect/platform-node` peer range in `.infra`.",
  },
  {
    name: "raycast",
    patterns: ["@raycast/*"],
    note: "Run `bun run build` in `integrations/apps/raycast/` and commit what it rewrites.",
  },
];

/** Extra reminders shown when a coupled package has an available update. */
export const COUPLED_NOTES: Readonly<Record<string, string>> = {
  "playwright-core": "Also update `scripts/in-playwright-image.sh` (version and digest).",
  "@types/bun":
    "Also update `packageManager` in `package.json` and `FROM oven/bun:` in `Dockerfile`.",
};

export type MiseToolSource = {
  readonly repo: string;
  readonly kind: "release" | "tag";
  readonly tagPrefix?: string;
};

/** Upstream GitHub repositories for every tool pinned in `mise.toml`. */
export const MISE_REPOS: Readonly<Record<string, MiseToolSource>> = {
  actionlint: { repo: "rhysd/actionlint", kind: "release" },
  ffmpeg: { repo: "FFmpeg/FFmpeg", kind: "tag", tagPrefix: "n" },
  hadolint: { repo: "hadolint/hadolint", kind: "release" },
  shellcheck: { repo: "koalaman/shellcheck", kind: "release" },
  zizmor: { repo: "zizmorcore/zizmor", kind: "release" },
};

/**
 * Packages allowed in `trustedDependencies`, each with why its install script is needed.
 * Checked by `test/dependencies.test.ts` so install scripts never slip in unnoticed.
 */
export const TRUSTED_DEPENDENCIES: Readonly<Record<string, string>> = {};

export function matchesPattern(pkg: string, pattern: string): boolean {
  if (pattern.endsWith("/*")) return pkg.startsWith(pattern.slice(0, -1));
  return pkg === pattern;
}

export function familyOf(pkg: string): Family | undefined {
  return FAMILIES.find((family) => family.patterns.some((p) => matchesPattern(pkg, p)));
}

type ParsedSemver = {
  major: number;
  minor: number;
  patch: number;
  pre: readonly (number | string)[];
};

/** Parses `v1.2.3`, `bun-v1.5.0`, `n9.1`, or `2.0.0-beta.88`; returns null for non-release tags. */
export function parseSemver(raw: string, tagPrefix = ""): ParsedSemver | null {
  let s = raw.trim();
  if (tagPrefix && s.startsWith(tagPrefix)) s = s.slice(tagPrefix.length);
  s = s.replace(/^(?:bun-)?v/, "");
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/.exec(s);
  if (!match) return null;
  const pre = match[4]
    ? match[4].split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part))
    : [];
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: match[3] ? Number(match[3]) : 0,
    pre,
  };
}

export function normalizeVersion(raw: string, tagPrefix = ""): string | null {
  const p = parseSemver(raw, tagPrefix);
  if (!p) return null;
  const base = `${p.major}.${p.minor}.${p.patch}`;
  return p.pre.length ? `${base}-${p.pre.join(".")}` : base;
}

export function compareSemver(aRaw: string, bRaw: string): number {
  const a = parseSemver(aRaw);
  const b = parseSemver(bRaw);
  if (!a || !b) return aRaw.localeCompare(bRaw);
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  // A release beats a prerelease on the same core version.
  if (a.pre.length === 0 && b.pre.length === 0) return 0;
  if (a.pre.length === 0) return 1;
  if (b.pre.length === 0) return -1;
  const len = Math.max(a.pre.length, b.pre.length);
  for (let i = 0; i < len; i++) {
    const ai = a.pre[i];
    const bi = b.pre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;
    if (typeof ai === "number" && typeof bi === "number") return ai - bi;
    if (typeof ai === "number") return -1;
    if (typeof bi === "number") return 1;
    return ai.localeCompare(bi);
  }
  return 0;
}

export type BumpKind = "major" | "minor" | "patch" | "prerelease";

export function bumpKind(current: string, next: string): BumpKind {
  const a = parseSemver(current);
  const b = parseSemver(next);
  if (!a || !b) return "minor";
  if (b.pre.length > 0 && a.major === b.major && a.minor === b.minor && a.patch === b.patch) {
    return "prerelease";
  }
  if (b.major !== a.major) return "major";
  if (b.minor !== a.minor) return "minor";
  return "patch";
}

export type NpmPackument = {
  "dist-tags"?: Record<string, string>;
  time?: Record<string, string>;
  versions?: Record<string, unknown>;
  repository?: string | { url?: string };
  homepage?: string;
};

export type PackageUpdate = {
  workspace: Workspace;
  name: string;
  section: "dependencies" | "devDependencies";
  current: string;
  ready: string | null;
  cooling: { version: string; publishedAt: string } | null;
  bump: BumpKind | null;
  family: string | null;
  url: string;
};

/** Turns npm `repository` / `homepage` metadata into a clean HTTPS link when possible. */
export function repoUrlOf(pkg: string, packument: NpmPackument): string {
  const raw =
    typeof packument.repository === "string"
      ? packument.repository
      : (packument.repository?.url ?? packument.homepage ?? "");
  const cleaned = raw
    .trim()
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/^ssh:\/\/git@github\.com\//, "https://github.com/")
    .replace(/^git@github\.com:/, "https://github.com/")
    .replace(/\.git$/, "");
  if (/^https?:\/\/\S+$/.test(cleaned)) return cleaned;
  return `https://www.npmjs.com/package/${encodeURIComponent(pkg)}`;
}

/**
 * Picks the newest npm version older than the cooldown window, and notes any newer version still
 * cooling down. Stable pins only consider stable versions up to `dist-tags.latest`; prerelease
 * pins also consider newer prereleases on the same channel (e.g. `-beta.*`).
 */
export function pickNpmUpdate(
  pkg: string,
  current: string,
  packument: NpmPackument,
  nowMs: number,
  cooldownDays = COOLDOWN_DAYS,
): Pick<PackageUpdate, "ready" | "cooling" | "bump" | "url"> {
  const url = repoUrlOf(pkg, packument);
  const cur = parseSemver(current);
  if (!cur) return { ready: null, cooling: null, bump: null, url };

  const cooldownMs = cooldownDays * 24 * 60 * 60 * 1000;
  const time = packument.time ?? {};
  const latestTag = packument["dist-tags"]?.["latest"];
  const currentPreChannel = typeof cur.pre[0] === "string" ? cur.pre[0] : null;
  const currentPreNumeric = cur.pre.length === 2 && typeof cur.pre[1] === "number";
  const allVersions = Object.keys(packument.versions ?? time).filter(
    (v) => v !== "created" && v !== "modified" && parseSemver(v) !== null,
  );

  const candidates = allVersions
    .filter((v) => {
      const p = parseSemver(v)!;
      if (compareSemver(v, current) <= 0) return false;
      if (p.pre.length === 0) {
        // Stay at or below `dist-tags.latest` so retracted/backported tags aren't suggested ahead of latest.
        return !latestTag || parseSemver(latestTag)?.pre.length !== 0
          ? true
          : compareSemver(v, latestTag) <= 0;
      }
      // Only suggest prereleases on the same channel, skipping ad-hoc branch tags (e.g.
      // `2.0.0-beta.test-export-fix-4`) when the current pin is a numbered beta (`-beta.88`).
      if (currentPreChannel === null || p.pre[0] !== currentPreChannel) return false;
      if (currentPreNumeric && !(p.pre.length === 2 && typeof p.pre[1] === "number")) return false;
      return true;
    })
    .toSorted((a, b) => compareSemver(b, a));

  if (candidates.length === 0) return { ready: null, cooling: null, bump: null, url };

  const isMature = (v: string) => {
    const published = time[v] ? Date.parse(time[v]) : Number.NaN;
    return Number.isFinite(published) && nowMs - published >= cooldownMs;
  };

  const newest = candidates[0]!;
  const ready = candidates.find(isMature) ?? null;
  const cooling =
    ready !== newest
      ? { version: newest, publishedAt: (time[newest] ?? "").slice(0, 10) || "recent" }
      : null;

  return {
    ready,
    cooling,
    bump: ready ? bumpKind(current, ready) : null,
    url,
  };
}

export type AuditAdvisory = {
  workspace: Workspace;
  pkg: string;
  severity: string;
  title: string;
  url: string;
  vulnerable: string;
};

/** Parses `bun audit --json` output into a flat list of advisories. */
export function parseAuditJson(workspace: Workspace, raw: string): AuditAdvisory[] {
  if (!raw.trim()) return [];
  const data = JSON.parse(raw) as Record<
    string,
    Array<{
      severity?: string;
      title?: string;
      url?: string;
      vulnerable_versions?: string;
    }>
  >;
  const out: AuditAdvisory[] = [];
  for (const [pkg, list] of Object.entries(data)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      out.push({
        workspace,
        pkg,
        severity: item.severity ?? "unknown",
        title: item.title ?? "(untitled advisory)",
        url: item.url ?? "",
        vulnerable: item.vulnerable_versions ?? "",
      });
    }
  }
  return out;
}

/** Parses `[tools]` from `mise.toml`. */
export function parseMiseTools(tomlText: string): Record<string, string> {
  const parsed = readToml(tomlText) as { tools?: Record<string, unknown> };
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(parsed.tools ?? {})) {
    if (typeof value === "string") out[name] = value;
  }
  return out;
}

export type ActionPin = {
  repo: string;
  versions: string[];
  files: string[];
};

const ACTION_USES =
  /^\s*-?\s*uses:\s*([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:\/[^\s@]+)?@[0-9a-f]{40}\s*#\s*(v?\d[\w.-]*)/;

/** Finds pinned third-party GitHub Actions (`uses: owner/repo@sha # vX.Y.Z`) across workflow files. */
export function parseWorkflowActions(workflows: ReadonlyMap<string, string>): ActionPin[] {
  const byRepo = new Map<string, { versions: Set<string>; files: Set<string> }>();
  for (const [file, content] of workflows) {
    for (const line of content.split("\n")) {
      const m = ACTION_USES.exec(line);
      if (!m) continue;
      const repo = m[1]!;
      const version = m[2]!.replace(/^v/, "");
      const entry = byRepo.get(repo) ?? { versions: new Set(), files: new Set() };
      entry.versions.add(version);
      entry.files.add(file);
      byRepo.set(repo, entry);
    }
  }
  return [...byRepo.entries()]
    .map(([repo, { versions, files }]) => ({
      repo,
      versions: [...versions].toSorted(compareSemver),
      files: [...files].toSorted(),
    }))
    .toSorted((a, b) => a.repo.localeCompare(b.repo));
}

export type ReleaseUpdate = {
  name: string;
  repo: string;
  current: string;
  ready: string | null;
  cooling: { version: string; publishedAt: string } | null;
  note?: string;
};

export type ReportData = {
  generatedAt: string;
  commit: string;
  runUrl: string;
  cooldownDays: number;
  audits: readonly AuditAdvisory[];
  packages: readonly PackageUpdate[];
  bun: ReleaseUpdate;
  miseTools: readonly ReleaseUpdate[];
  actions: readonly ReleaseUpdate[];
  warnings: readonly string[];
};

export type OpenIssue = {
  number: number;
  title: string;
  body: string;
};

/** Decides whether to edit the existing rolling issue, open a new one, or skip when clean. */
export function planReportIssue(
  openIssues: readonly OpenIssue[],
  hasFindings: boolean,
): { kind: "edit"; issueNumber: number } | { kind: "create" } | { kind: "skip" } {
  const existing = openIssues.find(
    (issue) => issue.body.includes(ISSUE_MARKER) || issue.title === ISSUE_TITLE,
  );
  if (existing) return { kind: "edit", issueNumber: existing.number };
  return hasFindings ? { kind: "create" } : { kind: "skip" };
}

export function hasActionableFindings(data: ReportData): boolean {
  return (
    data.audits.length > 0 ||
    data.packages.some((p) => p.ready !== null || p.cooling !== null) ||
    data.bun.ready !== null ||
    data.bun.cooling !== null ||
    data.miseTools.some((t) => t.ready !== null || t.cooling !== null) ||
    data.actions.some((a) => a.ready !== null || a.cooling !== null) ||
    data.warnings.length > 0
  );
}

const formatReleaseCol = (
  ready: string | null,
  cooling: { version: string; publishedAt: string } | null,
): string => {
  if (ready && cooling) return `\`${ready}\` (\`${cooling.version}\` *${cooling.publishedAt}*)`;
  if (ready) return `\`${ready}\``;
  if (cooling) return `\`${cooling.version}\` *cooling (${cooling.publishedAt})*`;
  return "up to date";
};

/** Renders the deterministic Markdown body for the rolling `Dependency report` GitHub issue. */
export function formatReport(data: ReportData): string {
  const lines: string[] = [
    ISSUE_MARKER,
    `Updated **${data.generatedAt.slice(0, 10)}** from \`${data.commit.slice(0, 7)}\`${data.runUrl ? ` ([workflow run](${data.runUrl}))` : ""}.`,
    `Versions published within the last **${data.cooldownDays} days** are marked *cooling* and held back.`,
    `To upgrade any item, follow \`.agents/skills/dependencies/SKILL.md\` (review changelogs, remove workarounds, and keep families together).`,
    "",
  ];

  // 1. Security advisories first.
  lines.push("## Security advisories (`bun audit`)", "");
  if (data.audits.length === 0) {
    lines.push("None found across `.`, `.infra`, and `integrations/apps/raycast`.", "");
  } else {
    lines.push(
      "| Workspace | Package | Severity | Advisory | Vulnerable |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const a of data.audits) {
      const title = a.title.replaceAll("|", "\\|");
      const link = a.url ? `[${title}](${a.url})` : title;
      lines.push(
        `| \`${a.workspace}\` | \`${a.pkg}\` | **${a.severity}** | ${link} | \`${a.vulnerable}\` |`,
      );
    }
    lines.push("");
  }

  // 2. Outdated Bun/npm packages grouped by workspace and family.
  lines.push("## Packages", "");
  const outdated = data.packages.filter((p) => p.ready !== null || p.cooling !== null);
  if (outdated.length === 0) {
    lines.push("All declared packages are up to date.", "");
  } else {
    for (const ws of WORKSPACES) {
      const items = outdated.filter((p) => p.workspace === ws);
      if (items.length === 0) continue;
      lines.push(`### \`${ws}\``, "");
      lines.push(
        "| Family | Package | Current | Available | Bump | Notes |",
        "| --- | --- | --- | --- | --- | --- |",
      );
      const sorted = items.toSorted((a, b) =>
        `${a.family ?? "zzz"}:${a.name}`.localeCompare(`${b.family ?? "zzz"}:${b.name}`),
      );
      for (const p of sorted) {
        const fam = p.family ? `\`${p.family}\`` : "—";
        const notes = [p.family ? familyOf(p.name)?.note : undefined, COUPLED_NOTES[p.name]].filter(
          Boolean,
        );
        lines.push(
          `| ${fam} | [\`${p.name}\`](${p.url}) | \`${p.current}\` | ${formatReleaseCol(p.ready, p.cooling)} | ${p.bump ?? "—"} | ${notes.join(" ") || "—"} |`,
        );
      }
      lines.push("");
    }
  }

  // 3. Bun & coupled pins.
  lines.push("## Bun & coupled pins", "");
  lines.push(
    `- **Bun** (\`packageManager\`, \`Dockerfile\`, \`@types/bun\`): \`${data.bun.current}\` → ${formatReleaseCol(data.bun.ready, data.bun.cooling)} ([releases](https://github.com/${data.bun.repo}/releases))`,
  );
  if (data.bun.note) lines.push(`  - ${data.bun.note}`);
  lines.push("");

  // 4. mise.toml tools.
  lines.push("## `mise.toml` tools", "");
  const outdatedMise = data.miseTools.filter((t) => t.ready !== null || t.cooling !== null);
  if (outdatedMise.length === 0) {
    lines.push("All `mise.toml` tools are up to date.", "");
  } else {
    lines.push("| Tool | Current | Available | Releases |", "| --- | --- | --- | --- |");
    for (const t of outdatedMise) {
      lines.push(
        `| \`${t.name}\` | \`${t.current}\` | ${formatReleaseCol(t.ready, t.cooling)} | [${t.repo}](https://github.com/${t.repo}/releases) |`,
      );
    }
    lines.push("");
  }

  // 5. GitHub Actions.
  lines.push("## GitHub Actions", "");
  const outdatedActions = data.actions.filter((a) => a.ready !== null || a.cooling !== null);
  if (outdatedActions.length === 0) {
    lines.push("All pinned GitHub Actions are up to date.", "");
  } else {
    lines.push("| Action | Current | Available | Releases |", "| --- | --- | --- | --- |");
    for (const a of outdatedActions) {
      lines.push(
        `| \`${a.repo}\` | \`${a.current}\` | ${formatReleaseCol(a.ready, a.cooling)} | [releases](https://github.com/${a.repo}/releases) |`,
      );
    }
    lines.push("");
  }

  if (data.warnings.length > 0) {
    lines.push("## Check warnings", "");
    for (const w of data.warnings) lines.push(`- ${w}`);
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

// --- Network & CLI orchestration (only executed when run directly) ---

function runCommand(
  cmd: string[],
  cwd?: string,
): { exitCode: number; stdout: string; stderr: string } {
  const res = Bun.spawnSync(cmd, { ...(cwd ? { cwd } : {}), stdout: "pipe", stderr: "pipe" });
  return {
    exitCode: res.exitCode ?? 1,
    stdout: res.stdout.toString(),
    stderr: res.stderr.toString(),
  };
}

function gh(args: string[]): string {
  const res = runCommand(["gh", ...args]);
  if (res.exitCode !== 0) {
    throw new Error(`gh ${args.join(" ")}: ${res.stderr.trim() || res.exitCode}`);
  }
  return res.stdout.trim();
}

function fetchGithubReleaseUpdate(
  name: string,
  current: string,
  source: MiseToolSource,
  nowMs: number,
  cooldownDays: number,
): { update: ReleaseUpdate; warning?: string } {
  const cooldownMs = cooldownDays * 24 * 60 * 60 * 1000;
  try {
    if (source.kind === "tag") {
      const tags = JSON.parse(gh(["api", `repos/${source.repo}/tags?per_page=30`])) as Array<{
        name: string;
      }>;
      const versions = tags
        .map((t) => normalizeVersion(t.name, source.tagPrefix))
        .filter((v): v is string => v !== null && !v.includes("-"))
        .toSorted((a, b) => compareSemver(b, a));
      const latest = versions[0];
      const ready = latest && compareSemver(latest, current) > 0 ? latest : null;
      return { update: { name, repo: source.repo, current, ready, cooling: null } };
    }

    const releases = JSON.parse(gh(["api", `repos/${source.repo}/releases?per_page=15`])) as Array<{
      tag_name: string;
      draft?: boolean;
      prerelease?: boolean;
      published_at?: string;
    }>;
    const valid = releases
      .filter((r) => !r.draft && !r.prerelease)
      .map((r) => ({
        version: normalizeVersion(r.tag_name, source.tagPrefix),
        publishedAt: r.published_at ?? "",
      }))
      .filter((r): r is { version: string; publishedAt: string } => r.version !== null)
      .filter((r) => compareSemver(r.version, current) > 0)
      .toSorted((a, b) => compareSemver(b.version, a.version));

    if (valid.length === 0) {
      return { update: { name, repo: source.repo, current, ready: null, cooling: null } };
    }
    const newest = valid[0]!;
    const mature = valid.find(
      (r) => r.publishedAt && nowMs - Date.parse(r.publishedAt) >= cooldownMs,
    );
    const ready = mature?.version ?? null;
    const cooling =
      ready !== newest.version
        ? { version: newest.version, publishedAt: newest.publishedAt.slice(0, 10) || "recent" }
        : null;
    return { update: { name, repo: source.repo, current, ready, cooling } };
  } catch (err) {
    return {
      update: { name, repo: source.repo, current, ready: null, cooling: null },
      warning: `Could not check ${source.repo} (${name}): ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function mapConcurrent<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length });
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await fn(items[idx]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function collectReport(
  root: string,
  opts: { commit: string; runUrl: string; cooldownDays: number },
): Promise<ReportData> {
  const nowMs = Date.now();
  const warnings: string[] = [];

  // 1. Declared npm packages across all workspaces.
  type Decl = {
    workspace: Workspace;
    name: string;
    section: "dependencies" | "devDependencies";
    current: string;
  };
  const declared: Decl[] = [];
  for (const ws of WORKSPACES) {
    const pkg = JSON.parse(readFileSync(join(root, ws, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    for (const section of ["dependencies", "devDependencies"] as const) {
      for (const [name, current] of Object.entries(pkg[section] ?? {})) {
        declared.push({ workspace: ws, name, section, current });
      }
    }
  }

  const uniqueNames = [...new Set(declared.map((d) => d.name))];
  const packuments = new Map<string, NpmPackument>();
  await mapConcurrent(uniqueNames, 8, async (name) => {
    try {
      const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      packuments.set(name, (await res.json()) as NpmPackument);
    } catch (err) {
      warnings.push(
        `Could not check npm package \`${name}\`: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  });

  const packages: PackageUpdate[] = declared.map((d) => {
    const packument = packuments.get(d.name);
    const picked = packument
      ? pickNpmUpdate(d.name, d.current, packument, nowMs, opts.cooldownDays)
      : {
          ready: null,
          cooling: null,
          bump: null,
          url: `https://www.npmjs.com/package/${encodeURIComponent(d.name)}`,
        };
    return {
      ...d,
      ...picked,
      family: familyOf(d.name)?.name ?? null,
    };
  });

  // 2. `bun audit --json` in each workspace.
  const audits: AuditAdvisory[] = [];
  for (const ws of WORKSPACES) {
    const res = runCommand(["bun", "audit", "--json"], join(root, ws));
    if (res.stdout.trim().startsWith("{")) {
      try {
        audits.push(...parseAuditJson(ws, res.stdout));
      } catch (err) {
        warnings.push(
          `Could not parse \`bun audit --json\` in \`${ws}\`: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    } else if (res.exitCode !== 0) {
      warnings.push(
        `\`bun audit --json\` failed in \`${ws}\`: ${res.stderr.trim() || res.exitCode}`,
      );
    }
  }

  // 3. Bun itself (`packageManager` in root package.json).
  const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    packageManager?: string;
  };
  const bunCurrent = rootPkg.packageManager?.match(/^bun@(.+)$/)?.[1] ?? "unknown";
  const bunCheck = fetchGithubReleaseUpdate(
    "bun",
    bunCurrent,
    { repo: "oven-sh/bun", kind: "release" },
    nowMs,
    opts.cooldownDays,
  );
  if (bunCheck.warning) warnings.push(bunCheck.warning);

  // 4. `mise.toml` tools.
  const miseToolsMap = parseMiseTools(readFileSync(join(root, "mise.toml"), "utf8"));
  const miseResults = Object.entries(miseToolsMap).map(([name, current]) => {
    const source = MISE_REPOS[name];
    if (!source) {
      warnings.push(
        `No upstream repo configured in \`MISE_REPOS\` for \`mise.toml\` tool \`${name}\`.`,
      );
      return { name, repo: "", current, ready: null, cooling: null };
    }
    const check = fetchGithubReleaseUpdate(name, current, source, nowMs, opts.cooldownDays);
    if (check.warning) warnings.push(check.warning);
    return check.update;
  });

  // 5. GitHub Actions across `.github/workflows/*.yml`.
  const workflowDir = join(root, ".github", "workflows");
  const workflowFiles = new Map(
    readdirSync(workflowDir)
      .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
      .map((f) => [f, readFileSync(join(workflowDir, f), "utf8")] as const),
  );
  const actionPins = parseWorkflowActions(workflowFiles);
  const actionResults = actionPins.map((pin) => {
    const lowest = pin.versions[0]!;
    const check = fetchGithubReleaseUpdate(
      pin.repo,
      lowest,
      { repo: pin.repo, kind: "release" },
      nowMs,
      opts.cooldownDays,
    );
    if (check.warning) warnings.push(check.warning);
    return { ...check.update, current: pin.versions.join(", ") };
  });

  return {
    generatedAt: new Date(nowMs).toISOString(),
    commit: opts.commit,
    runUrl: opts.runUrl,
    cooldownDays: opts.cooldownDays,
    audits,
    packages,
    bun: bunCheck.update,
    miseTools: miseResults,
    actions: actionResults,
    warnings,
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      "run-url": { type: "string", default: "" },
      commit: { type: "string", default: "" },
      "cooldown-days": { type: "string", default: String(COOLDOWN_DAYS) },
    },
  });

  const root = join(import.meta.dir, "..");
  const commit =
    values.commit || runCommand(["git", "rev-parse", "HEAD"], root).stdout.trim() || "unknown";
  const runUrl = values["run-url"];
  const dryRun = values["dry-run"];
  const cooldownDays = Number(values["cooldown-days"]);
  if (!Number.isFinite(cooldownDays) || cooldownDays < 0) {
    throw new Error(`Invalid --cooldown-days: ${values["cooldown-days"]}`);
  }

  const report = await collectReport(root, { commit, runUrl, cooldownDays });
  const body = formatReport(report);

  if (dryRun) {
    process.stdout.write(body);
    process.exit(0);
  }

  const openIssues = JSON.parse(
    gh(["issue", "list", "--state", "open", "--limit", "100", "--json", "number,title,body"]),
  ) as OpenIssue[];
  const action = planReportIssue(openIssues, hasActionableFindings(report));

  if (action.kind === "skip") {
    console.log("All dependencies are up to date and no report issue is open.");
    process.exit(0);
  }

  const dir = mkdtempSync(join(tmpdir(), "dep-report-"));
  const bodyFile = join(dir, "report.md");
  try {
    writeFileSync(bodyFile, body, "utf8");
    if (action.kind === "edit") {
      gh([
        "issue",
        "edit",
        String(action.issueNumber),
        "--title",
        ISSUE_TITLE,
        "--body-file",
        bodyFile,
      ]);
      console.log(`Updated dependency report issue #${action.issueNumber}`);
    } else {
      const url = gh(["issue", "create", "--title", ISSUE_TITLE, "--body-file", bodyFile]);
      console.log(`Opened dependency report issue: ${url}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
