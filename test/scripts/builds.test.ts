import { describe, expect, test } from "bun:test";

import { buildInfo, gitHead } from "@scripts/builds";

const now = new Date("2026-12-07T13:36:38.000Z");
const noGit = () => null;

describe("buildInfo", () => {
  test("the commit Railway builds, before the one a PAD_COMMIT or git names", () => {
    const env = { RAILWAY_GIT_COMMIT_SHA: "aaaaaaa1", PAD_COMMIT: "bbbbbbb2" };
    expect(buildInfo(env, now, () => "ccccccc3").commit).toBe("aaaaaaa1");
    expect(buildInfo({ PAD_COMMIT: "bbbbbbb2" }, now, () => "ccccccc3").commit).toBe("bbbbbbb2");
    expect(buildInfo({}, now, () => "ccccccc3").commit).toBe("ccccccc3");
  });

  test("without any of them, dev; and when and with which Bun, from package.json's repository", () => {
    expect(buildInfo({}, now, noGit)).toEqual({
      commit: "dev",
      built_at: "2026-12-07T13:36:38.000Z",
      bun: Bun.version,
      repo: "https://github.com/Levieber/my-scratchpad",
    });
  });
});

describe("gitHead", () => {
  test("the checkout's commit, or null where there is no git at all (the image's build stage)", () => {
    expect(gitHead()).toMatch(/^[0-9a-f]{40}$/);
    expect(gitHead("no-such-git")).toBeNull();
  });
});
