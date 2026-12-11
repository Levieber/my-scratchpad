import { describe, expect, test } from "bun:test";

import { pageOf, PAGES, sharePath, shareTokenOf } from "@/shared/pages";

describe("pageOf", () => {
  test("names the page an address is for, with or without a trailing slash", () => {
    expect(pageOf("/")).toBe("home");
    expect(pageOf("")).toBe("home");
    expect(pageOf("/notes")).toBe("notes");
    expect(pageOf("/notes/")).toBe("notes");
    expect(pageOf("/shared")).toBe("shared");
    expect(pageOf("/shared/")).toBe("shared");
    expect(pageOf("/agents")).toBe("agents");
    expect(pageOf("/trash")).toBe("trash");
    expect(pageOf("/trash/")).toBe("trash");
    expect(pageOf("/settings")).toBe("settings");
    expect(pageOf("/settings/")).toBe("settings");
  });

  test("an address that is no page opens Home", () => {
    expect(pageOf("/elsewhere")).toBe("home");
  });

  test("every page's address leads back to it", () => {
    for (const [page, path] of Object.entries(PAGES)) expect(pageOf(path)).toBe(page as never);
  });
});

describe("shareTokenOf", () => {
  const token = "Ab_-".repeat(10) + "xyz";

  test("reads the token of a shared note's address, and nothing else", () => {
    expect(shareTokenOf(sharePath(token))).toBe(token);
    expect(shareTokenOf(`${sharePath(token)}/`)).toBe(token);
    for (const path of [
      "/",
      "/notes",
      "/shared",
      "/agents",
      "/trash",
      "/settings",
      "/s/",
      `/s/${token}/more`,
      `/x/${token}`,
    ])
      expect([path, shareTokenOf(path)]).toEqual([path, null]);
  });

  test("a link cut short or mistyped is still a share page: the server says it leads nowhere", () => {
    expect(shareTokenOf("/s/short")).toBe("short");
    expect(shareTokenOf(sharePath(token.slice(0, -3)))).toBe(token.slice(0, -3));
  });

  test("a shared note's address is no page of the app", () => {
    expect(pageOf(sharePath(token))).toBe("home");
  });
});
