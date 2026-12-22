#!/usr/bin/env bun
// Publishes a Markdown report or an HTML page as an artifact of a pull request (its Artifacts tab;
// .agents/skills/ship-change/references/pr-artifacts.md):
//
//   bun run pr:artifact <pull request> <report.md | page.html>
//
// GitHub's extension uploads files for Markdown only, and only those named with `--attach`: any other
// local file stays a broken link. So the files are read from the report, and a missing one, or an
// HTML page that loads a file from beside it, stops it before anything is published. The artifact
// has the file's name: publishing again adds a version.
import { existsSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";

const INSTALL = "gh extension install github/gh-pr-artifact";

const isLocal = (address: string) => !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(address);

/** The files an HTML page loads from beside itself, which wouldn't be there once published. */
function besidePage(html: string) {
  const loaded = html.matchAll(
    /<(?:img|script|video|audio|source|iframe)\b[^>]*?\ssrc=["']([^"']+)["']|<link\b[^>]*?\shref=["']([^"']+)["']/gi,
  );
  return [...loaded].map((m) => (m[1] ?? m[2])!).filter(isLocal);
}

/** The local files a report shows (`![alt](path)`), once each, as absolute paths. */
function attachments(markdown: string, folder: string) {
  const shown = [...markdown.matchAll(/!\[[^\]]*\]\(<?([^)>]+?)>?\)/g)].map((m) => m[1]!);
  const local = shown.filter(isLocal);
  return [...new Set(local.map((path) => resolve(folder, decodeURIComponent(path))))];
}

if (import.meta.main) {
  const [pr, report, ...rest] = process.argv.slice(2);
  if (!pr || !report || !/\.(?:md|html)$/.test(report) || rest.length || !existsSync(report)) {
    console.error("Usage: bun run pr:artifact <pull request> <report.md | page.html>");
    process.exit(2);
  }
  const html = report.endsWith(".html");
  const text = await Bun.file(report).text();
  const beside = html ? besidePage(text) : [];
  if (beside.length) {
    console.error(`A page is published alone, so put these inside it:\n${beside.join("\n")}`);
    process.exit(2);
  }
  const files = html ? [] : attachments(text, dirname(resolve(report)));
  const missing = files.filter((file) => !existsSync(file));
  if (missing.length) {
    console.error(`Not found, so nothing was published:\n${missing.join("\n")}`);
    process.exit(2);
  }
  if (Bun.spawnSync(["gh", "pr-artifact", "--help"]).exitCode !== 0) {
    console.error(`GitHub's extension is missing. Install it once: ${INSTALL}`);
    process.exit(1);
  }
  const publish = ["pr-artifact", "publish", pr, "--name", basename(report, extname(report))];
  const attach = files.flatMap((file) => ["--attach", file]);
  const run = Bun.spawnSync(["gh", ...publish, "--body-file", report, ...attach], {
    stdout: "inherit",
    stderr: "inherit",
  });
  process.exit(run.exitCode);
}
