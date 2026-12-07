import { describe, expect, test } from "bun:test";

import { BUILD, commitUrl, shortCommit } from "@/shared/build";

describe("what a build is", () => {
  test("running from source, it is dev", () => {
    expect(BUILD).toEqual({ commit: "dev", built_at: null, bun: null, repo: null });
  });

  test("a commit is shown by its first seven characters; anything else as it is", () => {
    expect(shortCommit("e0f454bbaebaeabd58644154db8faeb58856ade3")).toBe("e0f454b");
    expect(shortCommit("dev")).toBe("dev");
  });

  test("links to its commit only when it knows both the commit and the repository", () => {
    const repo = "https://github.com/someone/pad";
    const built = { commit: "e0f454bb", built_at: null, bun: null, repo };
    expect(commitUrl(built)).toBe(`${repo}/commit/e0f454bb`);
    expect(commitUrl({ ...built, commit: "dev" })).toBeNull();
    expect(commitUrl({ ...built, repo: null })).toBeNull();
  });
});
