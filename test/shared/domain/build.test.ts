import { describe, expect, test } from "bun:test";

import { BUILD, commitUrl, runsAnother, shortCommit } from "@/shared/domain/build";

describe("what a build is", () => {
  test("running from source, it is dev", () => {
    expect(BUILD).toEqual({ commit: "dev", built_at: null, bun: null, repo: null });
  });

  test("a commit is shown by its first seven characters; anything else as it is", () => {
    expect(shortCommit("e0f454bbaebaeabd58644154db8faeb58856ade3")).toBe("e0f454b");
    expect(shortCommit("dev")).toBe("dev");
  });

  test("the server runs another build only when both are known deploys that differ", () => {
    expect(runsAnother("e0f454b", "1234abc")).toBe(true);
    expect(runsAnother("e0f454b", "e0f454b")).toBe(false);
    // Run from source on either side, or a server too old to say (or not reached yet): no notice.
    expect(runsAnother("dev", "1234abc")).toBe(false);
    expect(runsAnother("e0f454b", "dev")).toBe(false);
    expect(runsAnother("e0f454b", null)).toBe(false);
    expect(runsAnother("e0f454b", undefined)).toBe(false);
  });

  test("links to its commit only when it knows both the commit and the repository", () => {
    const repo = "https://github.com/someone/pad";
    const built = { commit: "e0f454bb", built_at: null, bun: null, repo };
    expect(commitUrl(built)).toBe(`${repo}/commit/e0f454bb`);
    expect(commitUrl({ ...built, commit: "dev" })).toBeNull();
    expect(commitUrl({ ...built, repo: null })).toBeNull();
  });
});
