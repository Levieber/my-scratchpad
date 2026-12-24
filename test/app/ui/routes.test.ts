import { describe, expect, test } from "bun:test";

import { hrefOf, type Route, routeOf } from "@/app/ui/helpers/routes";
import { PAGES } from "@/shared/domain/pages";

const at = (href: string) => routeOf(new URL(href, "https://pad.test"));

const empty = {
  q: "",
  layout: null,
  note: null,
  view: null,
  space: null,
  sort: null,
  doc: null,
};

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
    expect(at("/notes/abc12345?q=%23work%20-%23log&layout=table")).toEqual(route);
    expect(at("/?q=%23work%20-%23log&layout=table&note=abc12345")).toEqual(route);
    expect(at("/?note=abc12345")).toEqual({ page: "notes", ...empty, note: "abc12345" });
    expect(at("/notes/abc12345")).toEqual({ page: "notes", ...empty, note: "abc12345" });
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

  test("an open note is the path: the list's parameters stay in the query, and the path wins over an older ?note=", () => {
    expect(hrefOf({ page: "notes", ...empty, note: "abc12345" })).toBe("/notes/abc12345");
    expect(
      hrefOf({ page: "notes", ...empty, note: "abc12345", view: "Tasks", layout: "board" }),
    ).toBe("/notes/abc12345?view=Tasks&layout=board");
    expect(at("/notes/new?note=old")).toEqual({ page: "notes", ...empty, note: "new" });
    expect(hrefOf({ page: "notes", ...empty, note: "a b/c" })).toBe("/notes/a%20b%2Fc");
  });

  test("another page has no parameters", () => {
    for (const page of ["agents", "shared", "trash", "settings"] as const)
      expect(at(`/${page}?q=x&note=y&view=v&space=s`)).toEqual({ page, ...empty });
  });

  test("a documentation page is the path, and /docs alone is their index", () => {
    expect(at("/docs")).toEqual({ page: "docs", ...empty });
    expect(at("/docs/pad-view")).toEqual({ page: "docs", ...empty, doc: "pad-view" });
    expect(hrefOf({ page: "docs", ...empty, doc: "pad-view" })).toBe("/docs/pad-view");
    expect(hrefOf({ page: "docs", ...empty })).toBe(PAGES.docs);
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
      { page: "notes", ...empty, note: "a b/c?d#e" },
      { page: "notes", ...empty, view: "Tasks" },
      { page: "notes", ...empty, view: "Tasks", layout: "board", space: "none" },
      { page: "shared", ...empty },
      { page: "trash", ...empty },
      { page: "settings", ...empty },
    ];
    for (const route of routes) expect(at(hrefOf(route))).toEqual(route);
  });
});
