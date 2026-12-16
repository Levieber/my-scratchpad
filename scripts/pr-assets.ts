#!/usr/bin/env bun
// Puts a pull request's screenshots on the `assets` branch and prints the Markdown that shows them
// (.agents/skills/screenshots/SKILL.md):
//
//   bun run pr:assets [--folder <name>] <file.png>...
//
// `assets` holds images only, one folder per pull request (the current branch's name by default),
// and shares no history with `main`, so it is never merged and the repository's code never carries
// them. Written with git's plumbing, so the working tree and the checked-out branch are untouched.
// Each link names the commit it was written in, so a later upload never changes what an earlier
// description shows.
import { basename } from "node:path";

const BRANCH = "assets";

function git(args: string[], input?: string) {
  const run = Bun.spawnSync(["git", ...args], { stdin: input ? Buffer.from(input) : undefined });
  if (run.exitCode !== 0)
    throw new Error(`git ${args.join(" ")}: ${run.stderr.toString().trim() || run.exitCode}`);
  return run.stdout.toString().trim();
}

/** `owner/repo` of the GitHub remote `origin`, as configured (an `insteadOf` doesn't change it). */
function repository() {
  const url = git(["config", "--get", "remote.origin.url"]);
  const m = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(url);
  if (!m) throw new Error(`origin is not a GitHub repository: ${url}`);
  return m[1]!;
}

/** A folder name from a branch name: `feat/share-links` → `feat-share-links`. */
const folderOf = (branch: string) => branch.replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "");

function parse(argv: string[]) {
  const files: string[] = [];
  let folder: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--folder") folder = argv[++i];
    else files.push(argv[i]!);
  }
  return { files, folder: folderOf(folder ?? git(["rev-parse", "--abbrev-ref", "HEAD"])) };
}

/**
 * Commits `files` as `<folder>/` on top of the branch as the remote has it (another folder is
 * kept as it is; this one is replaced whole), pushes it, and answers the commit.
 */
function upload(files: string[], folder: string) {
  // Whether the branch exists is asked apart from fetching it, so a fetch that fails stops here
  // rather than starting the branch again. Qualified and without pruning: with `fetch.prune` on,
  // a short refspec prunes the very ref it fetches.
  const head =
    git(["ls-remote", "--heads", "origin", `refs/heads/${BRANCH}`]).split(/\s/)[0] || null;
  if (head)
    git([
      "fetch",
      "--quiet",
      "--no-prune",
      "origin",
      `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`,
    ]);
  const parent = head;
  const entries = files.map(
    (file) => `100644 blob ${git(["hash-object", "-w", file])}\t${basename(file)}`,
  );
  const sub = git(["mktree"], `${entries.join("\n")}\n`);
  const kept = parent
    ? git(["ls-tree", parent])
        .split("\n")
        .filter((line) => line && line.split("\t")[1] !== folder)
    : [];
  const root = git(["mktree"], `${[...kept, `040000 tree ${sub}\t${folder}`].join("\n")}\n`);
  const commit = git([
    "commit-tree",
    root,
    ...(parent ? ["-p", parent] : []),
    "-m",
    `Screenshots for ${folder}`,
  ]);
  git(["push", "--quiet", "origin", `${commit}:refs/heads/${BRANCH}`]);
  return commit;
}

if (import.meta.main) {
  const { files, folder } = parse(process.argv.slice(2));
  if (!files.length || files.some((f) => !f.endsWith(".png"))) {
    console.error("Usage: bun run pr:assets [--folder <name>] <file.png>...");
    process.exit(2);
  }
  const repo = repository();
  const commit = upload(files, folder);
  const base = `https://raw.githubusercontent.com/${repo}/${commit}/${folder}`;
  for (const file of files) {
    const name = basename(file);
    console.log(
      `<img src="${base}/${encodeURIComponent(name)}" width="420" alt="${name.replace(/\.png$/, "")}">`,
    );
  }
}
