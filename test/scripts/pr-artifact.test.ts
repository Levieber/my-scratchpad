// `bun run pr:artifact` with a stand-in for `gh` that records its arguments: which files it
// attaches, and what stops it before anything is published.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ROOT } from "@test/support";

const SCRIPT = join(ROOT, "scripts", "pr-artifact.ts");

let dir: string;
let calls: string;

const publish = (report: string, env: Record<string, string> = {}) => {
  writeFileSync(join(dir, "screenshots.md"), report);
  const run = Bun.spawnSync([process.execPath, SCRIPT, "12", "screenshots.md"], {
    cwd: dir,
    env: {
      ...process.env,
      PATH: `${join(dir, "bin")}:${process.env["PATH"]}`,
      CALLS: calls,
      ...env,
    },
  });
  return { code: run.exitCode, err: run.stderr.toString() };
};
const published = async () => (existsSync(calls) ? (await Bun.file(calls).text()).trim() : null);

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "pad-artifact-"));
  calls = join(dir, "calls");
  mkdirSync(join(dir, "bin"));
  mkdirSync(join(dir, "shots"));
  const gh = join(dir, "bin", "gh");
  writeFileSync(
    gh,
    '#!/bin/sh\n[ -n "$NO_EXTENSION" ] && exit 1\n[ "$2" = "--help" ] && exit 0\nprintf "%s\\n" "$*" > "$CALLS"\n',
  );
  chmodSync(gh, 0o755);
  for (const name of ["a.png", "b c.png", "clip.mp4"])
    writeFileSync(join(dir, "shots", name), name);
});
beforeEach(() => rmSync(calls, { force: true }));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("pr:artifact", () => {
  test("attaches each local image and video once, and leaves web addresses alone", async () => {
    const { code } = publish(
      "![A](./shots/a.png) ![again](shots/a.png)\n![B](<shots/b c.png>)\n![Clip](shots/clip.mp4)\n![web](https://example.com/x.png)",
    );
    expect(code).toBe(0);
    const shots = join(dir, "shots");
    expect(await published()).toBe(
      `pr-artifact publish 12 --name screenshots --body-file screenshots.md --attach ${shots}/a.png --attach ${shots}/b c.png --attach ${shots}/clip.mp4`,
    );
  });

  test("a file that isn't there stops it before publishing, and is named", async () => {
    const { code, err } = publish("![A](shots/a.png) ![gone](shots/gone.png)");
    expect(code).toBe(2);
    expect(err).toContain("gone.png");
    expect(await published()).toBeNull();
  });

  test("without GitHub's extension, says how to install it", async () => {
    const { code, err } = publish("Nothing to show", { NO_EXTENSION: "1" });
    expect(code).toBe(1);
    expect(err).toContain("gh extension install github/gh-pr-artifact");
    expect(await published()).toBeNull();
  });
});
