import { describe, expect, test } from "bun:test";

import { chosenLayout, readViewLayouts } from "@/modules/views/ui/helpers/layout-prefs";

describe("a view's layout on this device", () => {
  const board = { layout: "board" };

  test("a pick for the search wins, then this device's for its view, then the view's own", () => {
    expect(chosenLayout({ picked: "table", view: board, mine: "sections" })).toBe("table");
    expect(chosenLayout({ picked: null, view: board, mine: "sections" })).toBe("sections");
    expect(chosenLayout({ picked: null, view: board, mine: undefined })).toBe("board");
  });

  test("a view that leaves it to each device, or no view, leaves it to the preference", () => {
    expect(chosenLayout({ picked: null, view: { layout: null }, mine: undefined })).toBeNull();
    expect(chosenLayout({ picked: null, view: undefined, mine: undefined })).toBeNull();
  });

  test("what is kept reads back by view, forgetting a layout this app doesn't know", () => {
    expect(readViewLayouts('{"v1":"sections","v2":"calendar","v3":3}')).toEqual({ v1: "sections" });
    expect(readViewLayouts("not json")).toEqual({});
    expect(readViewLayouts("[]")).toEqual({});
    expect(readViewLayouts(null)).toEqual({});
  });
});
