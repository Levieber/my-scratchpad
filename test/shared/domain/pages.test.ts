import { describe, expect, test } from "bun:test";

import {
  DEV_PAGES,
  devRouteOf,
  invitePath,
  inviteTokenOf,
  resetPath,
  resetTokenOf,
  isAppAddress,
  LINK_PAGES,
  noteIdOf,
  notePath,
  pageOf,
  PAGES,
  shareHeadingHash,
  shareHeadingOf,
  sharePath,
  shareTokenOf,
} from "@/shared/domain/pages";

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

describe("the addresses of share and invite links", () => {
  const token = "Ab_-".repeat(10) + "xyz";
  const at = (address: string) => new URL(address, "https://pad.example.com");
  const shared = (inPath: boolean) => sharePath(token, { inPath });

  test("a new link keeps its secret after #, out of what a browser sends", () => {
    for (const path of [shared(false), invitePath(token), resetPath(token)]) {
      expect(at(path).hash).toBe(`#${token}`);
      expect(at(path).pathname).not.toContain(token);
    }
  });

  test("the secret is read from either share form or an invite fragment, and from nothing else", () => {
    for (const path of [shared(false), shared(true), `${shared(true)}/`])
      expect([path, shareTokenOf(at(path)), inviteTokenOf(at(path))]).toEqual([path, token, null]);
    expect([
      invitePath(token),
      inviteTokenOf(at(invitePath(token))),
      shareTokenOf(at(invitePath(token))),
    ]).toEqual([invitePath(token), token, null]);
    for (const path of [`/invite/${token}`, `/invite/${token}/`])
      expect([path, inviteTokenOf(at(path)), shareTokenOf(at(path))]).toEqual([path, null, null]);
    for (const path of ["/", "/notes", "/shared", "/settings", `/s/${token}/more`, `/x#${token}`])
      expect([path, shareTokenOf(at(path))]).toEqual([path, null]);
  });

  test("a reset link is read from its fragment alone, and by no other page", () => {
    const reset = at(resetPath(token));
    expect([resetTokenOf(reset), inviteTokenOf(reset), shareTokenOf(reset)]).toEqual([
      token,
      null,
      null,
    ]);
    expect(resetTokenOf(at(`/reset/${token}`))).toBeNull();
    expect(resetTokenOf(at(invitePath(token)))).toBeNull();
  });

  test("a heading rides along with either form, and leaves the secret as it was", () => {
    for (const path of [shared(false), shared(true)])
      for (const heading of ["budget", "déjà-vu", "a~b", "50%", "a#b"]) {
        const open = at(path + shareHeadingHash(at(path), heading).replace(`#${token}`, ""));
        expect([path, shareHeadingOf(open), shareTokenOf(open)]).toEqual([path, heading, token]);
        // From one heading to the next, the last takes the place of the first.
        expect(shareHeadingHash(open, "next")).toBe(shareHeadingHash(at(path), "next"));
        expect(open.pathname).not.toContain(heading);
      }
    for (const path of [shared(false), shared(true), `${shared(false)}~`, "/notes#budget"])
      expect([path, shareHeadingOf(at(path))]).toEqual([path, null]);
    expect(shareHeadingOf(at(`${shared(false)}~%E0%A4%A`))).toBe("%E0%A4%A");
  });

  test("a link cut short or mistyped is still a share page: the server says it leads nowhere", () => {
    expect(shareTokenOf(at("/s/short"))).toBe("short");
    expect(shareTokenOf(at("/s#short"))).toBe("short");
    expect(shareTokenOf(at("/s"))).toBe("");
  });

  test("a shared note's address is no page of the app", () => {
    expect(pageOf(at(shared(false)).pathname)).toBe("home");
  });
});

describe("devRouteOf", () => {
  test("parses dev workbench routes with or without trailing slashes", () => {
    expect(devRouteOf("/_dev")).toEqual({ view: "index" });
    expect(devRouteOf("/_dev/")).toEqual({ view: "index" });
    expect(devRouteOf("/_dev/components")).toEqual({ view: "components" });
    expect(devRouteOf("/_dev/components/")).toEqual({ view: "components" });
    expect(devRouteOf("/_dev/prototypes")).toEqual({ view: "prototypes", slug: null });
    expect(devRouteOf("/_dev/prototypes/")).toEqual({ view: "prototypes", slug: null });
    expect(devRouteOf("/_dev/prototypes/starter")).toEqual({
      view: "prototypes",
      slug: "starter",
    });
    expect(devRouteOf("/_dev/prototypes/starter/")).toEqual({
      view: "prototypes",
      slug: "starter",
    });
    expect(devRouteOf("/_dev/prototypes/my%20proto")).toEqual({
      view: "prototypes",
      slug: "my proto",
    });
  });

  test("returns null for app pages and malformed dev paths", () => {
    for (const path of [
      "/",
      "/notes",
      "/settings",
      "/dev/components",
      "/_dev/unknown",
      "/_dev/components/extra",
      "/_dev/prototypes/a/b",
    ])
      expect([path, devRouteOf(path)]).toEqual([path, null]);
  });

  test("dev routes stay separate from production PAGES", () => {
    const prod = new Set<string>(Object.values(PAGES));
    for (const path of DEV_PAGES) expect(prod.has(path)).toBe(false);
    expect(pageOf("/_dev/components")).toBe("home");
  });
});

describe("isAppAddress", () => {
  test("is true for every page and a shared note's, with or without a trailing slash", () => {
    for (const path of Object.values(PAGES)) {
      expect(isAppAddress(path)).toBe(true);
      expect(isAppAddress(`${path}/`)).toBe(true);
    }
    for (const path of LINK_PAGES) expect(isAppAddress(path)).toBe(true);
    expect(isAppAddress(notePath("abc"))).toBe(true);
    expect(isAppAddress(`${notePath("abc")}/`)).toBe(true);
  });

  test("is false for any other address", () => {
    for (const path of ["/nope", "/notes/a/b", "/s/a/b", "/invite/a", "/api/notes", "/_dev"])
      expect(isAppAddress(path)).toBe(false);
  });
});

describe("a note's address", () => {
  test("is the notes page with the id as its path, and reads back as it", () => {
    expect(notePath("abc12345")).toBe("/notes/abc12345");
    expect(noteIdOf("/notes/abc12345")).toBe("abc12345");
    expect(noteIdOf("/notes/abc12345/")).toBe("abc12345");
    expect(pageOf("/notes/abc12345")).toBe("notes");
    for (const id of ["a_b-c123", "with space", "100%", "ünï"])
      expect(noteIdOf(notePath(id))).toBe(id);
  });

  test("is no address for the list itself, another page or a longer path", () => {
    for (const path of ["/notes", "/notes/", "/", "/agents/x", "/notes/a/b", "/s/abc"])
      expect(noteIdOf(path)).toBeNull();
  });

  test("an id that isn't valid percent-encoding is read as written", () => {
    expect(noteIdOf("/notes/%E0%A4%A")).toBe("%E0%A4%A");
  });
});
