// `bun run upload:images` against a local remote that answers for a GitHub address (`insteadOf`): what
// it commits, what it keeps, and the links it prints.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ROOT } from "@test/support";

const SCRIPT = join(ROOT, "scripts", "upload-images.ts");
const GITHUB = "https://github.com/someone/scratchpad.git";

let dir: string;
let work: string;
let remote: string;

const git = (cwd: string, ...args: string[]) => {
  const run = Bun.spawnSync(["git", ...args], { cwd });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  return run.stdout.toString().trim();
};

const upload = (...args: string[]) => {
  const run = Bun.spawnSync(["bun", SCRIPT, ...args], { cwd: work });
  return { code: run.exitCode, out: run.stdout.toString().trim().split("\n") };
};

const files = () => git(remote, "ls-tree", "-r", "--name-only", "assets").split("\n");

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "pad-assets-"));
  remote = join(dir, "remote.git");
  work = join(dir, "work");
  git(dir, "init", "--quiet", "--bare", remote);
  git(dir, "init", "--quiet", "--initial-branch=main", work);
  for (const [key, value] of [
    ["user.name", "Test"],
    ["user.email", "test@example.com"],
    // Hermetic: global git config may require SSH signing with a key absent from a sandbox.
    ["commit.gpgsign", "false"],
    ["remote.origin.url", GITHUB],
    [`url.${remote}.insteadOf`, GITHUB],
    // As many people have it: a short refspec once pruned the ref it fetched, so the next upload
    // started the branch again and was refused.
    ["fetch.prune", "true"],
  ])
    git(work, "config", key!, value!);
  git(work, "commit", "--quiet", "--allow-empty", "-m", "init");
  git(work, "checkout", "--quiet", "-b", "feat/one");
  for (const name of ["a.png", "b.png"]) writeFileSync(join(work, name), `not really ${name}`);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("upload:images", () => {
  test("puts the files in the branch's folder and prints links pinned to the commit", () => {
    const { code, out } = upload("a.png", "b.png");
    const commit = git(remote, "rev-parse", "assets");
    expect(code).toBe(0);
    expect(out).toEqual([
      `<img src="https://raw.githubusercontent.com/someone/scratchpad/${commit}/feat-one/a.png" width="420" alt="a">`,
      `<img src="https://raw.githubusercontent.com/someone/scratchpad/${commit}/feat-one/b.png" width="420" alt="b">`,
    ]);
    expect(files()).toEqual(["feat-one/a.png", "feat-one/b.png"]);
    // Images only, and no history shared with the code: it can't be merged by accident.
    expect(git(remote, "rev-list", "assets").split("\n")).toHaveLength(1);
    expect(git(work, "status", "--porcelain")).toBe("?? a.png\n?? b.png");
  });

  test("keeps other folders, replaces its own whole, and only ever adds commits", () => {
    git(work, "checkout", "--quiet", "-b", "feat/two");
    expect(upload("a.png").code).toBe(0);
    git(work, "checkout", "--quiet", "feat/one");
    expect(upload("b.png").code).toBe(0);
    expect(upload("--folder", "readme draft", "a.png").code).toBe(0);
    expect(files()).toEqual(["feat-one/b.png", "feat-two/a.png", "readme-draft/a.png"]);
    expect(git(remote, "rev-list", "assets").split("\n")).toHaveLength(4);
  });

  test("gives each issue a folder of its own", () => {
    expect(upload("--issue", "7", "a.png").code).toBe(0);
    expect(upload("--issue", "8", "b.png").code).toBe(0);
    expect(files()).toEqual(expect.arrayContaining(["issue-7/a.png", "issue-8/b.png"]));
  });

  test("refuses what isn't a PNG, and a remote that isn't on GitHub, before pushing", () => {
    const before = git(remote, "rev-parse", "assets");
    expect(upload("notes.txt").code).toBe(2);
    git(work, "config", "remote.origin.url", remote);
    expect(upload("a.png").code).not.toBe(0);
    git(work, "config", "remote.origin.url", GITHUB);
    expect(git(remote, "rev-parse", "assets")).toBe(before);
  });
});
