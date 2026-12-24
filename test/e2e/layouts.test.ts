// Each layout of the notes (views/domain/layouts.ts) in a real browser: at a phone's widths and a
// desktop's, from the keyboard, offline, and from a link opened somewhere else.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  focused,
  openView,
  rail,
  railViews,
  row,
  saveView,
  test,
  useApp,
  violations,
} from "@test/e2e/support";
import type { Page } from "playwright-core";

import { LAYOUTS } from "@/modules/views/domain/layouts";
import type { View } from "@/shared/domain/domain";
import { en } from "@/shared/i18n";

const WIDTHS = [320, 390, 1280];

/** The layout the notes are shown in (notes.tsx), once it has settled on `expected`. */
const shownAs = (page: Page, expected: string) =>
  page.locator(`nav[aria-label=Notes][data-layout=${expected}]`).waitFor();

const pick = (page: Page, label: string) =>
  page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: label }).click();

describeE2E("layouts", () => {
  const app = useApp();
  const views = async () =>
    (await (await fetch(new URL("/api/views", app.server.url))).json()) as View[];

  for (const width of WIDTHS)
    test(`at ${width} px every layout fits: no sideways scroll, 24 px targets`, async () => {
      await app.api.create({
        title: `A long title that has to wrap somewhere on a phone ${width}`,
        body: "- [ ] one\n- [x] two\n\n```ts\nconst wide = 'a line of code far wider than any phone';\n```",
        tags: ["layouts", "a-rather-long-tag-name"],
      });
      const page = await app.open(width);
      const found: Record<string, string[]> = {};
      for (const { key } of LAYOUTS) {
        const label = en.web.views.layouts[key];
        await pick(page, label);
        // A phone has no room for the table: it shows the list.
        await shownAs(page, key === "table" && width < 721 ? "list" : key);
        found[key] = await violations(page);
      }
      expect(found).toEqual(Object.fromEntries(LAYOUTS.map((l) => [l.key, []])));
    }, 20_000);

  test("a note's checklist shows its progress, whatever its tags", async () => {
    await app.api.create({
      title: "Release rules",
      body: "- [x] one\n- [ ] two",
      tags: ["reference"],
    });
    const page = await app.open(1280, "/?q=%23reference");
    for (const layout of ["List", "Grid"]) {
      await pick(page, layout);
      await shownAs(page, layout.toLowerCase());
      await eventually(async () =>
        expect(await row(page, "Release rules").textContent()).toContain("1/2"),
      );
    }
  });

  test("keyboard only: the picker's arrows, and Space", async () => {
    await app.api.create({ body: "keyboard layouts" });
    const page = await app.open();
    // The search is the rail's, so Tab from it goes through the rail: the picker is one
    // tab stop of the page's toolbar, its chosen layout the one focused.
    await page.getByRole("radio", { name: "List" }).focus();
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(
      "List",
    );
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await shownAs(page, "grid");
    // The device remembers it: a new page opens in it.
    await page.reload();
    await shownAs(page, "grid");
  });

  test("the picker's hint stays on it when its arrows change the layout, and the picker moves", async () => {
    await app.api.create({ title: "Hint follows", body: "x" });
    const page = await app.open(1280);
    const picker = page.getByRole("radiogroup", { name: "Layout" });
    await picker.getByRole("radio", { name: "List" }).focus();
    // List and grid place the picker differently, so the hint has to move with it.
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await shownAs(page, "list");
    await eventually(async () => {
      const [radio, hint] = await page.evaluate(() => {
        const centre = (el: Element | null | undefined) => {
          const r = el?.getBoundingClientRect();
          return r ? Math.round(r.x + r.width / 2) : null;
        };
        const open = [...document.querySelectorAll("[data-slot=pad-tooltip-content]")].filter(
          (t) => t.textContent === "List" && !t.closest("[data-ending-style]"),
        );
        return [centre(document.activeElement), centre(open.at(-1))];
      });
      expect(hint).not.toBeNull();
      expect(Math.abs(hint! - radio!)).toBeLessThanOrEqual(4);
    });
  });

  test("switches layout offline", async () => {
    await app.api.create({ body: "offline layouts" });
    const page = await app.open();
    await page.getByRole("button", { name: /^offline layouts/ }).waitFor();
    await page.context().setOffline(true);
    for (const { key } of [...LAYOUTS].toReversed()) {
      const label = en.web.views.layouts[key];
      await pick(page, label);
      await shownAs(page, key);
    }
    await page.getByRole("button", { name: /^offline layouts/ }).waitFor();
    await page.context().setOffline(false);
  }, 20_000);

  test("an address reopens the same search, layout and note somewhere else", async () => {
    await app.api.create({ title: "Linked", body: "found by its link", tags: ["linked"] });
    const page = await app.open();
    await page.getByRole("combobox", { name: "Search" }).fill("#linked");
    await pick(page, "Table");
    await shownAs(page, "table");
    await page.getByRole("table").getByRole("button", { name: "Linked", exact: true }).click();
    await page.getByPlaceholder("Title").waitFor();
    await eventually(() => expect(new URL(page.url()).pathname).toMatch(/^\/notes\/[^/]+$/));
    const url = page.url();
    expect(Object.fromEntries(new URL(url).searchParams)).toMatchObject({
      q: "#linked",
      layout: "table",
    });

    // A fresh context: nothing in its storage, so all it has is the address.
    const other = await (await app.context()).newPage();
    await other.goto(url);
    await eventually(async () =>
      expect(await other.getByPlaceholder("Title").inputValue()).toBe("Linked"),
    );
    expect(await other.getByRole("combobox", { name: "Search" }).inputValue()).toBe("#linked");
  }, 20_000);

  test("a view keeps its layout and its table's order", async () => {
    await app.api.create({ title: "b sorted", body: "x", tags: ["sorted"] });
    await app.api.create({ title: "a sorted", body: "y", tags: ["sorted"] });
    const page = await app.open();
    await page.getByRole("combobox", { name: "Search" }).fill("#sorted");
    await pick(page, "Table");
    await saveView(page, "Sorted");
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Sorted")).toMatchObject({ layout: "table" }),
    );

    await page.getByRole("columnheader", { name: "Title" }).getByRole("button").click();
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Sorted")?.options).toEqual({
        sort: { by: "title", desc: false },
      }),
    );
    const titles = page.getByRole("table").getByRole("row").locator("td:first-child");
    await eventually(async () =>
      expect(await titles.allInnerTexts()).toEqual(["a sorted", "b sorted"]),
    );

    // Somewhere else, with another preference, the view still says table.
    const other = await app.open(1280);
    await pick(other, "Grid");
    await openView(other, "Sorted");
    await shownAs(other, "table");
  }, 20_000);

  test("a view saved after choosing a board's columns keeps them", async () => {
    await app.api.create({ title: "Columns kept", body: "x", tags: ["colskept", "urgent"] });
    const page = await app.open(1280, "/?q=%23colskept&layout=board");
    await shownAs(page, "board");
    await page.locator("button[aria-haspopup]", { hasText: /^Columns/ }).click();
    await page.getByRole("radio", { name: "Tags", exact: true }).click();
    await page.getByLabel("A column per tag, in order").fill("urgent, later");
    await page.getByRole("button", { name: "Show" }).click();
    await page.getByRole("region", { name: "urgent" }).waitFor();

    await saveView(page, "Columns");
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Columns")).toMatchObject({
        layout: "board",
        options: { groupBy: { by: "tags", tags: ["urgent", "later"] } },
      }),
    );
  }, 20_000);

  test("a board grouped by month: its date property, newest month first, saved with the view", async () => {
    await app.api.create({ title: "Old bill", body: "x", tags: ["monthly", "date:2026-10-03"] });
    await app.api.create({ title: "New bill", body: "x", tags: ["monthly", "date:2026-12-05"] });
    const page = await app.open(1280, "/?q=%23monthly&layout=board");
    await shownAs(page, "board");
    await page.locator("button[aria-haspopup]", { hasText: /^Columns/ }).click();
    await page.getByRole("radio", { name: "Month", exact: true }).click();
    await page.getByLabel("Date property, grouped by month").fill("date");
    await page.getByRole("button", { name: "Show" }).click();
    const columns = page.getByRole("region", { name: /2026$/ });
    await columns.first().waitFor();
    expect(await columns.allInnerTexts()).toHaveLength(2);
    expect(await columns.first().getAttribute("aria-label")).toBe("December 2026");

    await saveView(page, "Monthly");
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Monthly")).toMatchObject({
        options: { groupBy: { by: "month", property: "date" } },
      }),
    );
  }, 20_000);

  test("a view in the rail shows its layout's icon, the picker's, and a search's without a layout", async () => {
    await app.api.saveView({ name: "Iconed", query: "#iconed", layout: "board" });
    await app.api.saveView({ name: "Plain", query: "#plain" });
    const page = await app.open(1280);
    const icon = (name: string) =>
      railViews(page).getByRole("link", { name, exact: true }).locator("svg").getAttribute("class");
    const board = await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Board" })
      .locator("svg")
      .getAttribute("class");
    expect(await icon("Iconed")).toBe(board);
    // A rail's places line up by their icons: a view leaving the layout to each device
    // shows it is a search, not a layout it doesn't have.
    expect(await icon("Plain")).toContain("lucide-search");
  }, 20_000);

  test("board: status columns by default, and No status hidden from the view's options", async () => {
    await app.api.create({ title: "Unsorted", body: "x", tags: ["hidenone"] });
    await app.api.saveView({ name: "Hide none", query: "#hidenone", layout: "board" });
    const page = await app.open(1280);
    await openView(page, "Hide none");
    await shownAs(page, "board");
    const headings = page.locator("nav[aria-label=Notes] section[aria-label]");
    await eventually(async () =>
      expect(await headings.evaluateAll((s) => s.map((e) => e.getAttribute("aria-label")))).toEqual(
        ["Todo", "Doing", "Later", "Done", "No status"],
      ),
    );

    await page.locator("button[aria-haspopup]", { hasText: /^Columns/ }).click();
    await page.getByRole("checkbox", { name: "Show “No status”" }).click();
    await page.getByRole("button", { name: "Show" }).click();
    await page.getByRole("region", { name: "No status" }).waitFor({ state: "detached" });
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Hide none")?.options).toEqual({
        groupBy: {
          by: "prefix",
          prefix: "status:",
          columns: ["todo", "doing", "later", "done"],
          hideNone: true,
        },
      }),
    );
    // Hidden from the board, not from the search: the list still shows the note.
    await pick(page, "List");
    await shownAs(page, "list");
    await page.locator("nav[aria-label=Notes]").getByText("Unsorted", { exact: true }).waitFor();
  }, 20_000);

  // A board once hid its fifth column past the canvas's edge on a laptop: 15rem columns need
  // 1248 px, and beside the rail the canvas has about 980.
  // A table header once left the body's top padding open above it, rows showing through as they
  // scrolled by, and a parent's link (lifted over the row's cover) drew over the header.
  test("table: the header sticks flush to the top of the scroll, over everything in the rows", async () => {
    const parent = await app.api.create({ title: "Sticky parent", body: "", tags: ["stuck"] });
    for (let i = 0; i < 25; i++)
      await app.api.create({
        title: `Stuck ${i}`,
        body: "",
        tags: ["stuck"],
        parent_id: parent.id,
      });
    const page = await app.open(1280, "/?layout=table&q=%23stuck");
    await page.locator("[data-slot=pad-table] tbody tr").nth(20).waitFor();
    const seen = await page.evaluate(async () => {
      const body = document.querySelector("[data-slot=pad-page-body]")!;
      body.scrollTop = 263;
      await new Promise<void>((r) => {
        requestAnimationFrame(() => requestAnimationFrame(() => r()));
      });
      const head = document.querySelector("[data-slot=pad-table] thead")!.getBoundingClientRect();
      // Every point along the header's top row, and a parent's link under it, belong to the header.
      const owners = [
        ...document.querySelectorAll(
          "[data-slot=pad-table] tbody button, [data-slot=pad-table] tbody a",
        ),
      ]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.top < head.bottom && r.bottom > head.top)
        .map(
          (r) =>
            document
              .elementFromPoint(r.left + 4, Math.max(r.top, head.top) + 2)
              ?.closest("thead, tbody")?.tagName,
        );
      return { gap: head.top - body.getBoundingClientRect().top, under: owners.length, owners };
    });
    expect(seen.gap).toBe(0);
    expect(seen.under).toBeGreaterThan(0);
    expect(seen.owners.every((o) => o === "THEAD")).toBe(true);
  });

  // Columns are at least 15rem wide, so a card's badges rarely wrap: a five-status board scrolls
  // sideways in its own row on a laptop and fits once the window is wide enough.
  for (const [width, fits] of [
    [1280, false],
    [1920, true],
  ] as const)
    test(`board: a status board's five columns ${fits ? "fit" : "scroll sideways in their row, not the page,"} at ${width} px`, async () => {
      await app.api.create({ title: "Fits", body: "x", tags: ["boardfit", "status:todo"] });
      const page = await app.open(width, "/?q=%23boardfit&layout=board");
      await shownAs(page, "board");
      const board = page.locator("nav[aria-label=Notes] section[aria-label]");
      await eventually(async () => expect(await board.count()).toBe(5));
      const { overflow, narrowest, scrolls, reachable } = await board.first().evaluate((s) => {
        const columns = s.parentElement!;
        const body = document.querySelector("[data-slot=pad-page] .scroll-column")!;
        const before = columns.scrollLeft;
        columns.scrollLeft = columns.scrollWidth;
        const lastInView =
          columns.lastElementChild!.getBoundingClientRect().right <=
          body.getBoundingClientRect().right + 1;
        columns.scrollLeft = before;
        return {
          overflow: columns.scrollWidth - columns.clientWidth,
          narrowest: Math.min(...[...columns.children].map((c) => c.getBoundingClientRect().width)),
          scrolls: ["auto", "scroll"].includes(getComputedStyle(columns).overflowX),
          reachable: lastInView,
        };
      });
      expect(narrowest).toBeGreaterThanOrEqual(15 * 16 - 1);
      // The last column can always be scrolled into view, never clipped away.
      expect(scrolls).toBe(true);
      expect(reachable).toBe(true);
      if (fits) expect(overflow).toBe(0);
      else expect(overflow).toBeGreaterThan(0);
    });

  test("board: the keyboard moves a note with the Move to submenu, which lands in its history", async () => {
    const note = await app.api.create({
      title: "Board keys",
      body: "x",
      tags: ["boardkeys", "status:todo"],
    });
    const page = await app.open(1280, "/?q=%23boardkeys&layout=board");
    await shownAs(page, "board");
    const todo = page.getByRole("region", { name: "todo" });
    await todo.getByRole("button", { name: "Board keys", exact: true }).waitFor();

    // As a fast keyboard presses them, with no wait for a menu to open (shared/ui/helpers/held-keys.ts): Enter
    // opens on Pin, two down is Move to, right opens it on its checked Todo, one down is Doing.
    await todo.getByRole("button", { name: 'Options for "Board keys"' }).focus();
    for (const key of ["Enter", "ArrowDown", "ArrowDown", "ArrowRight", "ArrowDown", "Enter"])
      await page.keyboard.press(key);

    await page
      .getByRole("region", { name: "doing" })
      .getByRole("button", { name: "Board keys", exact: true })
      .waitFor();
    // Focus was in the submenu as the card moved: it follows the card's Options (shared/ui/helpers/focus-follows.ts).
    await eventually(async () =>
      expect(await focused(page)).toEqual({ name: 'Options for "Board keys"', section: "Doing" }),
    );
    await eventually(async () =>
      expect((await app.api.get(note.id)).tags).toEqual(["boardkeys", "status:doing"]),
    );
    const history = (await (
      await fetch(new URL(`/api/notes/${note.id}/revisions`, app.server.url))
    ).json()) as {
      tags: string[];
    }[];
    expect(history[0]?.tags).toEqual(["boardkeys", "status:doing"]);
  }, 20_000);

  test("board: keys wait for a menu whose frames come late, as on a busy machine", async () => {
    await app.api.create({ title: "Slow keys", body: "x", tags: ["slowkeys", "status:todo"] });
    const page = await app.open(1280, "/?q=%23slowkeys&layout=board");
    await shownAs(page, "board");
    const todo = page.getByRole("region", { name: "todo" });
    await todo.getByRole("button", { name: 'Options for "Slow keys"' }).focus();
    // Timers run on while frames stall, and a menu moves focus on a frame.
    await page.evaluate(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) => window.setTimeout(() => frame(draw), 1_500);
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
    });
    for (const key of ["Enter", "ArrowDown", "ArrowDown", "ArrowRight", "ArrowDown", "Enter"])
      await page.keyboard.press(key);

    await page
      .getByRole("region", { name: "doing" })
      .getByRole("button", { name: "Slow keys", exact: true })
      .waitFor();
  }, 30_000);

  test("board: a move made offline is sent once back online", async () => {
    const note = await app.api.create({ title: "Board offline", body: "x", tags: ["boardoff"] });
    const page = await app.open(1280, "/?q=%23boardoff&layout=board");
    const card = page.getByRole("button", { name: "Board offline", exact: true });
    await card.waitFor();
    await page.context().setOffline(true);
    await page.getByRole("button", { name: 'Options for "Board offline"' }).click();
    await page.getByRole("menuitem", { name: "Move to" }).click();
    await page.getByRole("menuitemradio", { name: "Done" }).click();
    await page
      .getByRole("region", { name: "done" })
      .getByRole("button", { name: "Board offline", exact: true })
      .waitFor();
    expect((await app.api.get(note.id)).tags).toEqual(["boardoff"]);
    await page.context().setOffline(false);
    await eventually(
      async () => expect((await app.api.get(note.id)).tags).toEqual(["boardoff", "status:done"]),
      10_000,
    );
  }, 25_000);

  test("board: a card dragged to a column moves there", async () => {
    const note = await app.api.create({ title: "Board drag", body: "x", tags: ["boarddrag"] });
    const page = await app.open(1280, "/?q=%23boarddrag&layout=board");
    const card = page.getByRole("button", { name: "Board drag", exact: true });
    await card.dragTo(page.getByRole("region", { name: "doing" }));
    await eventually(async () =>
      expect((await app.api.get(note.id)).tags).toEqual(["boarddrag", "status:doing"]),
    );
  }, 20_000);

  test("pages: open a page from the keyboard, follow its breadcrumbs, add a subpage", async () => {
    const page = await app.api.create({ title: "Pages project", body: "the project" });
    const spec = await app.api.create({ title: "Pages spec", body: "x", parent_id: page.id });
    const p = await app.open(1280, "/?layout=pages");
    await shownAs(p, "pages");
    // Its name says what it will do next, so it is found by the part that stays.
    // The layout's tree, not the rail's, which holds the same page.
    const toggle = p
      .getByRole("list", { name: "Pages" })
      .getByRole("button", { name: /the pages under "Pages project"/ });
    await toggle.focus();
    await p.keyboard.press("Enter");
    await eventually(async () => expect(await toggle.getAttribute("aria-expanded")).toBe("true"));
    await p.getByRole("button", { name: "Pages spec", exact: true }).click();
    // The note takes the canvas; the rail's tree is how one moves between pages.
    await rail(p).getByRole("link", { name: "Pages project" }).waitFor();

    const crumbs = p.getByRole("navigation", { name: "Breadcrumb" });
    await crumbs.getByRole("button", { name: "Pages project" }).click();
    await eventually(async () =>
      expect(await p.getByPlaceholder("Title").inputValue()).toBe("Pages project"),
    );
    const subpages = p.getByRole("navigation", { name: "Subpages" });
    await subpages.getByRole("button", { name: "Pages spec" }).waitFor();

    await subpages.getByRole("button", { name: "Subpage" }).click();
    await p.keyboard.type("Pages notes, filed under the project");
    await eventually(async () => {
      const under = (await (
        await fetch(new URL(`/api/notes?parent=${page.id}`, app.server.url))
      ).json()) as { id: string }[];
      expect(under.map((n) => n.id).toSorted()).toHaveLength(2);
      expect(under.map((n) => n.id)).toContain(spec.id);
    }, 10_000);
  }, 25_000);

  test("pages: a subpage made offline is filed under its page once back online", async () => {
    const page = await app.api.create({ title: "Offline project", body: "x" });
    const p = await app.open(1280);
    await p
      .getByRole("button", { name: /^Offline project/ })
      .first()
      .click();
    await p.getByRole("navigation", { name: "Subpages" }).waitFor();
    await p.context().setOffline(true);
    await p
      .getByRole("navigation", { name: "Subpages" })
      .getByRole("button", { name: "Subpage" })
      .click();
    await p.keyboard.type("written on the train");
    await p.getByRole("navigation", { name: "Breadcrumb" }).waitFor({ timeout: 10_000 });
    await p.context().setOffline(false);
    await eventually(async () => {
      const under = (await (
        await fetch(new URL(`/api/notes?parent=${page.id}`, app.server.url))
      ).json()) as { body: string }[];
      expect(under.map((n) => n.body)).toEqual(["written on the train"]);
    }, 10_000);
  }, 25_000);

  test("a layout this app doesn't know shows as the list, and says so", async () => {
    const page = await app.open(1280, "/?layout=calendar");
    await shownAs(page, "list");
    await page.getByRole("note").getByText("calendar").waitFor();
  });
});
