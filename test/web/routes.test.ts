import { describe, expect, test } from "bun:test";

import { PAGES } from "@/shared/pages";
import { hrefOf, type Route, routeOf } from "@/web/lib/routes";

const at = (href: string) => routeOf(new URL(href, "https://pad.test"));

describe("routes", () => {
  test("bare / opens Home, while /notes opens All notes", () => {
    expect(at("/")).toEqual({ page: "home", q: "", layout: null, note: null, view: null });
    expect(at("/notes")).toEqual({ page: "notes", q: "", layout: null, note: null, view: null });
  });

  test("reads the search, the layout, the view and the open note from /notes and legacy /?… links", () => {
    expect(at("/notes?q=%23work%20kind%3Areference&layout=table&note=abc12345")).toEqual({
      page: "notes",
      q: "#work kind:reference",
      layout: "table",
      note: "abc12345",
      view: null,
    });
    expect(at("/?q=%23work%20kind%3Areference&layout=table&note=abc12345")).toEqual({
      page: "notes",
      q: "#work kind:reference",
      layout: "table",
      note: "abc12345",
      view: null,
    });
    expect(at("/?note=abc12345")).toEqual({
      page: "notes",
      q: "",
      layout: null,
      note: "abc12345",
      view: null,
    });
    expect(at("/?view=Tasks")).toEqual({
      page: "notes",
      q: "",
      layout: null,
      note: null,
      view: "Tasks",
    });
    expect(at("/?layout=board")).toEqual({
      page: "notes",
      q: "",
      layout: "board",
      note: null,
      view: null,
    });
  });

  test("another page has no parameters", () => {
    for (const page of ["shared", "trash", "settings"] as const)
      expect(at(`/${page}?q=x&note=y&view=v`)).toEqual({
        page,
        q: "",
        layout: null,
        note: null,
        view: null,
      });
  });

  test("leaves out what is empty", () => {
    expect(hrefOf({ page: "home", q: "x", layout: "grid", note: "n", view: "v" })).toBe(PAGES.home);
    expect(hrefOf({ page: "notes", q: "  ", layout: null, note: null, view: null })).toBe(
      PAGES.notes,
    );
    expect(hrefOf({ page: "notes", q: "", layout: "grid", note: null, view: null })).toBe(
      "/notes?layout=grid",
    );
    expect(hrefOf({ page: "shared", q: "x", layout: "grid", note: "n", view: null })).toBe(
      PAGES.shared,
    );
    expect(hrefOf({ page: "trash", q: "x", layout: "grid", note: "n", view: null })).toBe(
      PAGES.trash,
    );
    expect(hrefOf({ page: "settings", q: "x", layout: "grid", note: "n", view: null })).toBe(
      PAGES.settings,
    );
  });

  test("an address built from a route reads back as it", () => {
    const routes: Route[] = [
      { page: "home", q: "", layout: null, note: null, view: null },
      {
        page: "notes",
        q: "#todo author:agent & more?",
        layout: "calendar",
        note: "a_b-c123",
        view: null,
      },
      { page: "notes", q: "", layout: null, note: "only-a-note", view: null },
      { page: "notes", q: "", layout: null, note: null, view: "Tasks" },
      { page: "shared", q: "", layout: null, note: null, view: null },
      { page: "trash", q: "", layout: null, note: null, view: null },
      { page: "settings", q: "", layout: null, note: null, view: null },
    ];
    for (const route of routes) expect(at(hrefOf(route))).toEqual(route);
  });
});
