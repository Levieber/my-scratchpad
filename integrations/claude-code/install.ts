#!/usr/bin/env bun
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

// Wire the scratchpad into Claude Code (user scope). Idempotent; safe to re-run.
//   bun run setup:claude                 install everything
//   bun run setup:claude --no-service    skip the local systemd server (e.g. Railway-only)
//   bun run setup:claude --uninstall     remove everything this script added
import { $ } from "bun";

import { type Settings, withOurs, withoutOurs } from "./settings";

const REPO = resolve(import.meta.dir, "../..");
// Prefer the PATH entry (e.g. a mise shim) over execPath, which pins a version directory that upgrades remove.
const BUN = Bun.which("bun") ?? process.execPath;
const HOME = homedir();
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR ?? join(HOME, ".claude");
const SETTINGS = join(CLAUDE_DIR, "settings.json");
const CLAUDE_MD = join(CLAUDE_DIR, "CLAUDE.md");
const SKILL_LINK = join(CLAUDE_DIR, "skills", "scratchpad");
// The review skill went with the agent hooks; installs from before then still have its link.
const RETIRED_SKILL_LINK = join(CLAUDE_DIR, "skills", "pad-review");
// Where the review hook kept each session's edited files.
const RETIRED_EDITS = join(
  process.env.XDG_CACHE_HOME ?? join(HOME, ".cache"),
  "scratchpad",
  "edits",
);
const PAD_LINK = join(HOME, ".local", "bin", "pad");
// `bun run build:pad` writes it; the link follows every rebuild.
const PAD_BINARY = join(REPO, "dist", "pad");
const UNIT = join(
  process.env.XDG_CONFIG_HOME ?? join(HOME, ".config"),
  "systemd",
  "user",
  "scratchpad.service",
);
const args = new Set(process.argv.slice(2));
const withService = !args.has("--no-service");

const step = (msg: string) => console.log(`\x1b[1m→ ${msg}\x1b[0m`);

const link = (target: string, path: string) => {
  mkdirSync(dirname(path), { recursive: true });
  rmSync(path, { force: true });
  symlinkSync(target, path);
};

// Read settings, apply `fn` (see settings.ts), write back with a backup.
function editSettings(fn: (s: Settings) => Settings) {
  const exists = existsSync(SETTINGS);
  const cur: Settings = exists ? JSON.parse(readFileSync(SETTINGS, "utf8")) : {};
  if (exists) copyFileSync(SETTINGS, `${SETTINGS}.bak-scratchpad`);
  const s = fn(cur);
  mkdirSync(CLAUDE_DIR, { recursive: true });
  writeFileSync(SETTINGS, JSON.stringify(s, null, 2) + "\n");
}

// Replace (or remove, when block is null) the managed block in CLAUDE.md, leaving the rest untouched.
function editClaudeMd(block: string | null) {
  const cur = existsSync(CLAUDE_MD) ? readFileSync(CLAUDE_MD, "utf8") : "";
  const rest = cur
    .replace(/<!-- scratchpad:start -->[\s\S]*?<!-- scratchpad:end -->\n?/, "")
    .trimEnd();
  const parts = [rest, block?.trim()].filter(Boolean);
  writeFileSync(CLAUDE_MD, parts.length ? parts.join("\n\n") + "\n" : "");
}

async function install() {
  // Compiled with bytecode: `pad` starts in ~25 ms instead of ~100 ms from source.
  step(`pad CLI (compiled) -> ${PAD_LINK}`);
  await $`${BUN} run build:pad`.cwd(REPO);
  for (const f of ["src/cli.ts", "src/mcp.ts"]) chmodSync(join(REPO, f), 0o755);
  link(PAD_BINARY, PAD_LINK);

  if (withService) {
    step(`local server as systemd user service (${UNIT})`);
    mkdirSync(dirname(UNIT), { recursive: true });
    writeFileSync(
      UNIT,
      `[Unit]
Description=Scratchpad API + PWA (local)
After=network.target

[Service]
WorkingDirectory=${REPO}
Environment=NODE_ENV=production
Environment=PATH=${dirname(BUN)}:/usr/bin:/bin
ExecStart=/bin/sh ${join(REPO, "scripts/start.sh")} server
Restart=on-failure

[Install]
WantedBy=default.target
`,
    );
    await $`systemctl --user daemon-reload`;
    await $`systemctl --user enable scratchpad.service`.quiet();
    await $`systemctl --user restart scratchpad.service`;
  }

  step("MCP server 'scratchpad' (user scope)");
  await $`claude mcp remove --scope user scratchpad`.quiet().nothrow();
  await $`claude mcp add --scope user scratchpad -- ${BUN} ${join(REPO, "src/mcp.ts")}`;

  step(`skill -> ${SKILL_LINK}`);
  link(join(REPO, "integrations/claude-code/skill"), SKILL_LINK);
  rmSync(RETIRED_SKILL_LINK, { force: true });
  rmSync(RETIRED_EDITS, { recursive: true, force: true });

  // Also removes the hooks earlier installs added.
  step(`permissions -> ${SETTINGS} (backup: settings.json.bak-scratchpad)`);
  editSettings(withOurs);

  step(`instructions block -> ${CLAUDE_MD}`);
  editClaudeMd(readFileSync(join(import.meta.dir, "CLAUDE.snippet.md"), "utf8"));

  step("check");
  if (withService) await Bun.sleep(800);
  await $`${PAD_LINK} status`.nothrow();
  console.log("\nDone. Restart Claude Code sessions to pick up the MCP server and skill.");
}

async function uninstall() {
  step("removing scratchpad integration");
  if (existsSync(UNIT)) {
    await $`systemctl --user disable --now scratchpad.service`.quiet().nothrow();
    rmSync(UNIT);
    await $`systemctl --user daemon-reload`.nothrow();
  }
  await $`claude mcp remove --scope user scratchpad`.quiet().nothrow();
  rmSync(SKILL_LINK, { force: true });
  rmSync(RETIRED_SKILL_LINK, { force: true });
  rmSync(RETIRED_EDITS, { recursive: true, force: true });
  rmSync(PAD_LINK, { force: true });
  if (existsSync(SETTINGS)) editSettings(withoutOurs);
  if (existsSync(CLAUDE_MD)) editClaudeMd(null);
  console.log("Removed. Your notes (the database) were kept.");
}

await (args.has("--uninstall") ? uninstall() : install());
