#!/usr/bin/env bun
// Publishes a Markdown report as an artifact of a pull request (its Artifacts tab), with the
// screenshots and videos it shows (.agents/skills/screenshots/SKILL.md):
//
//   bun run pr:artifact <pull request> <report.md>
//
// GitHub's extension uploads only the files named with `--attach`, and a local file left out stays
// a broken link. So the files are read from the report, and one that is missing stops it before
// anything is published. The artifact has the report's name: publishing again adds a version.
import { existsSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

const INSTALL = "gh extension install github/gh-pr-artifact";

/** The local files a report shows (`![alt](path)`), once each, as absolute paths. */
function attachments(markdown: string, folder: string) {
  const shown = [...markdown.matchAll(/!\[[^\]]*\]\(<?([^)>]+?)>?\)/g)].map((m) => m[1]!);
  const local = shown.filter((path) => !/^[a-z][a-z\d+.-]*:/i.test(path));
  return [...new Set(local.map((path) => resolve(folder, decodeURIComponent(path))))];
}

if (import.meta.main) {
  const [pr, report, ...rest] = process.argv.slice(2);
  if (!pr || !report?.endsWith(".md") || rest.length || !existsSync(report)) {
    console.error("Usage: bun run pr:artifact <pull request> <report.md>");
    process.exit(2);
  }
  const files = attachments(await Bun.file(report).text(), dirname(resolve(report)));
  const missing = files.filter((file) => !existsSync(file));
  if (missing.length) {
    console.error(`Not found, so nothing was published:\n${missing.join("\n")}`);
    process.exit(2);
  }
  if (Bun.spawnSync(["gh", "pr-artifact", "--help"]).exitCode !== 0) {
    console.error(`GitHub's extension is missing. Install it once: ${INSTALL}`);
    process.exit(1);
  }
  const publish = ["pr-artifact", "publish", pr, "--name", basename(report, ".md")];
  const attach = files.flatMap((file) => ["--attach", file]);
  const run = Bun.spawnSync(["gh", ...publish, "--body-file", report, ...attach], {
    stdout: "inherit",
    stderr: "inherit",
  });
  process.exit(run.exitCode);
}
