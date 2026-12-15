import { describe, expect, test } from "bun:test";

import { PAGES } from "@/shared/pages";
import { hrefOf, type Route, routeOf } from "@/web/lib/routes";

const at = (href: string) => routeOf(new URL(href, "https://pad.test"));

const empty = { q: "", layout: null, note: null, view: null, space: null, sort: null };

describe("routes", () => {
  test("bare / opens Home, while /notes opens All notes", () => {
    expect(at("/")).toEqual({ page: "home", ...empty });
    expect(at("/notes")).toEqual({ page: "notes", ...empty });
  });

  test("reads the search, the layout, the view and the open note from /notes and legacy /?… links", () => {
    const route: Route = {
      page: "notes",
      ...empty,
      q: "#work -#log",
      layout: "table",
      note: "abc12345",
    };
    expect(at("/notes?q=%23work%20-%23log&layout=table&note=abc12345")).toEqual(route);
    expect(at("/?q=%23work%20-%23log&layout=table&note=abc12345")).toEqual(route);
    expect(at("/?note=abc12345")).toEqual({ page: "notes", ...empty, note: "abc12345" });
    expect(at("/?view=Tasks")).toEqual({ page: "notes", ...empty, view: "Tasks" });
    expect(at("/?layout=board")).toEqual({ page: "notes", ...empty, layout: "board" });
  });

  test("a view, how it is shown and the Space it keeps to open from one link", () => {
    expect(at("/notes?view=Tasks&layout=sections&space=launch01")).toEqual({
      page: "notes",
      ...empty,
      view: "Tasks",
      layout: "sections",
      space: "launch01",
    });
    expect(at("/?space=none")).toEqual({ page: "notes", ...empty, space: "none" });
    expect(
      hrefOf({ page: "notes", ...empty, view: "Tasks", layout: "sections", space: "launch01" }),
    ).toBe("/notes?view=Tasks&layout=sections&space=launch01");
  });

  test("another page has no parameters", () => {
    for (const page of ["agents", "shared", "trash", "settings"] as const)
      expect(at(`/${page}?q=x&note=y&view=v&space=s`)).toEqual({ page, ...empty });
  });

  test("leaves out what is empty", () => {
    const set = { q: "x", layout: "grid", note: "n", view: "v", space: "s" };
    expect(hrefOf({ page: "home", ...set })).toBe(PAGES.home);
    expect(hrefOf({ page: "notes", ...empty, q: "  " })).toBe(PAGES.notes);
    expect(hrefOf({ page: "notes", ...empty, layout: "grid" })).toBe("/notes?layout=grid");
    for (const page of ["agents", "shared", "trash", "settings"] as const)
      expect(hrefOf({ page, ...set })).toBe(PAGES[page]);
  });

  test("an address built from a route reads back as it", () => {
    const routes: Route[] = [
      { page: "home", ...empty },
      {
        page: "notes",
        ...empty,
        q: "#todo author:agent & more?",
        layout: "calendar",
        note: "a_b-c123",
      },
      { page: "notes", ...empty, note: "only-a-note" },
      { page: "notes", ...empty, view: "Tasks" },
      { page: "notes", ...empty, view: "Tasks", layout: "board", space: "none" },
      { page: "shared", ...empty },
      { page: "trash", ...empty },
      { page: "settings", ...empty },
    ];
    for (const route of routes) expect(at(hrefOf(route))).toEqual(route);
  });
});
