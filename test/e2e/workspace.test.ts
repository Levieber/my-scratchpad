// The workspace frame around the notes: the workspace rail beside one page from `wide`
// up, a drawer behind ☰ below it, and the notes views on `Page` (header, toolbar, one column).
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  openNote,
  rail,
  railViews,
  row,
  saveView,
  test,
  useApp,
} from "@test/e2e/support";
import type { Page } from "playwright-core";

const box = async (page: Page, selector: string) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return r ? { left: r.left, right: r.right, width: r.width } : null;
  }, selector);

describeE2E("the workspace", () => {
  const app = useApp();

  test("at 1280 px the rail sits beside the page, holds the views, the pages and the links, and collapses", async () => {
    const top = await app.api.create({ title: "Garden", body: "", tags: [] });
    await app.api.create({ title: "Tomatoes", body: "", tags: [], parent_id: top.id });
    await app.api.saveView({ name: "Tasks", query: "#task", layout: "board" });
    await app.api.create({ title: "Counted", body: "", tags: ["task"] });
    const page = await app.open(1280);
    await rail(page).waitFor();

    // Side by side: the rail about 246 px wide, the page taking the rest of the canvas.
    const aside = (await box(page, "aside[data-slot=pad-rail]"))!;
    const main = (await box(page, "main[data-slot=pad-page]"))!;
    expect(aside.left).toBe(0);
    expect(Math.abs(aside.width - 248)).toBeLessThanOrEqual(4);
    expect(main.left).toBeGreaterThanOrEqual(aside.right - 1);
    expect(main.right).toBeGreaterThan(1270);

    // The page says where it is, in its h1, the tab's name and the rail's current place.
    const title = page.getByRole("heading", { level: 1 });
    expect(await title.textContent()).toBe("All notes");
    await eventually(async () =>
      expect(await title.evaluate((h) => h === document.activeElement)).toBe(true),
    );
    expect(await page.title()).toStartWith("All notes · ");
    const views = railViews(page);
    expect(await views.getByRole("link", { name: "All notes" }).getAttribute("aria-current")).toBe(
      "page",
    );

    // Each view says how many notes it finds, in the rail's quiet figures (every page counted).
    const tasks = views.getByRole("link", { name: "Tasks" });
    await eventually(async () =>
      expect(await tasks.locator("[data-slot=pad-rail-count]").textContent()).toBe("1"),
    );
    const all = views
      .getByRole("link", { name: "All notes" })
      .locator("[data-slot=pad-rail-count]");
    await eventually(async () => expect(Number(await all.textContent())).toBeGreaterThanOrEqual(3));

    // The rail's own capture and search: New is the one primary action while the rail is there.
    await rail(page).getByRole("button", { name: "New", exact: true }).waitFor();
    await rail(page).getByRole("combobox", { name: "Search" }).waitFor();
    expect(
      await page.locator("main").getByRole("button", { name: "New", exact: true }).count(),
    ).toBe(0);

    // A saved view opens from the rail: its search, its layout, its name as the page's title.
    await views.getByRole("link", { name: "Tasks" }).click();
    await eventually(async () => expect(await title.textContent()).toBe("Tasks"));
    expect(await views.getByRole("link", { name: "Tasks" }).getAttribute("aria-current")).toBe(
      "page",
    );
    await page.locator("nav[aria-label=Notes][data-layout=board]").waitFor();
    // The address names the view, which stands for its search.
    await eventually(() => expect(new URL(page.url()).searchParams.get("view")).toBe("Tasks"));
    expect(new URL(page.url()).searchParams.get("q")).toBeNull();
    await views.getByRole("link", { name: "All notes" }).click();
    await eventually(async () => expect(await title.textContent()).toBe("All notes"));

    // The pages tree: a page opens onto the pages under it.
    const pages = rail(page).getByRole("group", { name: "Pages" });
    await pages.getByRole("button", { name: 'Open the pages under "Garden"' }).click();
    await pages.getByRole("link", { name: "Tomatoes" }).waitFor();

    // The links under the navigation, then the status and the theme.
    for (const name of ["Agents", "Shared", "Trash", "Settings", "Docs"])
      await rail(page).getByRole("link", { name }).waitFor();
    // Everything is exported from Data & backups; the rail offers it only for a search.
    expect(
      await rail(page)
        .getByRole("button", { name: /^Export/ })
        .count(),
    ).toBe(0);
    await rail(page).getByRole("radiogroup", { name: "Theme" }).waitFor();
    expect(await rail(page).getByText("online").count()).toBe(1);

    // Shared and Trash show their active counts in the rail's uniform quiet figures.
    const sharedLink = rail(page).getByRole("link", { name: "Shared" });
    const trashLink = rail(page).getByRole("link", { name: "Trash" });
    await eventually(async () => {
      expect(await sharedLink.locator("[data-slot=pad-rail-count]").textContent()).toBe("0");
      expect(await trashLink.locator("[data-slot=pad-rail-count]").textContent()).toBe("0");
    });

    // Clicking Shared / Trash navigates to their pages and marks the rail item current.
    await sharedLink.click();
    await page.getByRole("heading", { level: 1, name: "Shared" }).waitFor();
    expect(await sharedLink.getAttribute("aria-current")).toBe("page");
    await trashLink.click();
    await page.getByRole("heading", { level: 1, name: "Trash" }).waitFor();
    expect(await trashLink.getAttribute("aria-current")).toBe("page");
    await views.getByRole("link", { name: "All notes" }).click();
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();

    // Collapsed for focus, New moves into the page's header; shown again, back to the rail.
    await page.getByRole("button", { name: "Hide sidebar" }).click();
    await rail(page).waitFor({ state: "hidden" });
    expect((await box(page, "main[data-slot=pad-page]"))!.left).toBe(0);
    await page.locator("main").getByRole("button", { name: "New", exact: true }).waitFor();
    await page.getByRole("button", { name: "Show sidebar" }).click();
    await rail(page).waitFor();
  });

  test("the rail's Pages holds every page, however many notes sit at the top, asking for pages only", async () => {
    const old = await app.api.create({ title: "Oldest page", body: "", tags: [] });
    await app.api.create({ title: "Under the oldest", body: "", tags: [], parent_id: old.id });
    // More than the 200 most recently changed notes at the top, all newer than the page.
    for (let i = 0; i < 201; i++) await app.api.create({ title: `Loose ${i}`, tags: ["loose"] });
    const tops: string[] = [];
    const page = await app.open(1280);
    page.on("request", (r) => {
      if (/\/api\/notes\?.*parent=none/.test(r.url())) tops.push(r.url());
    });
    await page.reload();
    const pages = rail(page).getByRole("group", { name: "Pages" });
    await pages.getByRole("link", { name: "Oldest page" }).waitFor();
    expect(await pages.getByRole("link", { name: /^Loose / }).count()).toBe(0);
    // What the rail reads of the top is its pages, never every note there.
    expect(tops.length).toBeGreaterThan(0);
    expect(tops.filter((url) => !url.includes("pages=true"))).toEqual([]);
  }, 60_000);

  test("closing a note brings the list back where it was scrolled to, not to the top", async () => {
    for (let i = 0; i < 60; i++) await app.api.create({ title: `Kept ${i}`, tags: ["kept"] });
    const page = await app.open(1280, "/?q=%23kept");
    await row(page, "Kept 59").waitFor();
    const body = page.locator("[data-slot=pad-page-body]");
    await body.evaluate((el) => {
      el.scrollTop = 1500;
    });
    const before = await body.evaluate((el) => el.scrollTop);
    expect(before).toBeGreaterThan(1000);
    // A note in view there, opened: it takes the canvas, the list goes.
    const title = await page.evaluate(() => {
      const top = document.querySelector("[data-slot=pad-page-body]")!.getBoundingClientRect().top;
      const items = [...document.querySelectorAll("nav[aria-label=Notes] li")];
      const seen = items.find((li) => li.getBoundingClientRect().top > top + 40);
      return seen?.querySelector("button")?.textContent ?? "";
    });
    expect(title).toStartWith("Kept ");
    await openNote(page, title);
    await page.getByPlaceholder("Title").waitFor();
    await page.getByRole("button", { name: "Back to list" }).click();
    await row(page, title).waitFor();
    await eventually(async () =>
      expect(Math.abs((await body.evaluate((el) => el.scrollTop)) - before)).toBeLessThanOrEqual(2),
    );
    // From a note, another search (the same 60 notes, asked another way) starts at its top.
    await openNote(page, title);
    await page.getByPlaceholder("Title").waitFor();
    await rail(page).getByRole("combobox", { name: "Search" }).fill("Kept #kept");
    await row(page, "Kept 59").waitFor();
    expect(await body.evaluate((el) => el.scrollTop)).toBe(0);
  }, 60_000);

  test("a note opened takes the whole canvas beside the rail; the rail's search brings the list back", async () => {
    await app.api.create({ title: "Canvas note", body: "hello", tags: [] });
    const page = await app.open(1280);
    await openNote(page, "Canvas note");
    await page.getByPlaceholder("Title").waitFor();
    // No list beside it: the note is the page.
    expect(await page.getByRole("navigation", { name: "Notes" }).count()).toBe(0);
    await rail(page).waitFor();
    await rail(page).getByRole("combobox", { name: "Search" }).fill("canvas");
    await page.getByRole("navigation", { name: "Notes" }).waitFor();
    expect(await page.getByPlaceholder("Title").count()).toBe(0);
  });

  // The rail once filled the window at exactly 721 px: `max-wide:` was built as
  // `max-width: 720.999px`, which Chrome rounds to 721 px, so the phone's rules held there too.
  test("at 720 px the rail is a drawer, at 721 px it sits beside the page; neither scrolls sideways", async () => {
    const page = await app.open(720);
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();
    expect(await rail(page).count()).toBe(0);
    await page.setViewportSize({ width: 721, height: 800 });
    await rail(page).waitFor();
    const sizes = await page.evaluate(() => ({
      rail: document.querySelector("[data-slot=pad-rail]")!.getBoundingClientRect().width,
      page: document.querySelector("[data-slot=pad-page]")!.getBoundingClientRect().width,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(Math.abs(sizes.rail - 248)).toBeLessThanOrEqual(4);
    expect(sizes.page).toBeGreaterThan(400);
    expect(sizes.sideways).toBe(0);
  });

  for (const width of [320, 390])
    test(`at ${width} px the rail is a drawer behind ☰, and the header keeps New`, async () => {
      const page = await app.open(width);
      await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();
      expect(await rail(page).count()).toBe(0);
      await page.locator("main").getByRole("button", { name: "New", exact: true }).waitFor();
      // The search is on the page, where its results are, and Ctrl+K reaches it.
      const onPage = page.locator("main").getByRole("combobox", { name: "Search" });
      await page.keyboard.press("Control+k");
      await eventually(async () =>
        expect(await onPage.evaluate((el) => el === document.activeElement)).toBe(true),
      );

      await page.getByRole("button", { name: "Open navigation" }).click();
      const drawer = page.getByRole("dialog", { name: "Workspace" });
      await drawer.waitFor();
      await drawer.getByRole("link", { name: "All notes" }).waitFor();
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });

      // The drawer has its own search, as the page does: Ctrl+K goes to it while it is open, and
      // Enter closes the drawer onto the results.
      await page.getByRole("button", { name: "Open navigation" }).click();
      const inDrawer = drawer.getByRole("combobox", { name: "Search" });
      await inDrawer.waitFor();
      await page.keyboard.press("Control+k");
      await eventually(async () =>
        expect(await inDrawer.evaluate((el) => el === document.activeElement)).toBe(true),
      );
      await page.keyboard.type("drawer search");
      await page.keyboard.press("Enter");
      await drawer.waitFor({ state: "hidden" });
      await page.getByRole("heading", { level: 1, name: "Search" }).waitFor();
      expect(await onPage.inputValue()).toBe("drawer search");
      // Closed, the page's box is Ctrl+K's again.
      await page.keyboard.press("Control+k");
      await eventually(async () =>
        expect(await onPage.evaluate((el) => el === document.activeElement)).toBe(true),
      );

      // New from the drawer: the drawer closes and the new note's body keeps the focus.
      await page.getByRole("button", { name: "Open navigation" }).click();
      await drawer.getByRole("button", { name: "New", exact: true }).click();
      await drawer.waitFor({ state: "hidden" });
      await page.waitForTimeout(400); // past the drawer's closing animation, where focus returns
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("TEXTAREA");
      await page.getByRole("button", { name: "Back to list" }).click();

      // Going somewhere closes it.
      await page.getByRole("button", { name: "Open navigation" }).click();
      await drawer.getByRole("link", { name: "Settings" }).click();
      await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
      expect(await drawer.count()).toBe(0);
    });

  test("the toolbar: segmented filter tracks, the tags, the layout, the board's columns; Save view in the header", async () => {
    await app.api.create({ title: "Tracked", body: "", tags: ["status:todo", "toolbar"] });
    const page = await app.open(1280);
    const toolbar = page.locator("[data-slot=pad-page-toolbar]");
    for (const name of ["Author", "Layout"])
      await toolbar.getByRole("radiogroup", { name }).waitFor();
    await toolbar.getByRole("group", { name: "Tags" }).waitFor();
    // A track: one muted surface, its chosen segment filled.
    const track = await toolbar
      .getByRole("radiogroup", { name: "Author" })
      .evaluate((el) => el.getAttribute("data-slot"));
    expect(track).toBe("pad-segmented");

    await toolbar.getByRole("radio", { name: "Board" }).click();
    await toolbar.getByRole("button", { name: /^Columns/ }).waitFor();

    // Saving the search is the header's, once there is a search to save.
    expect(await page.getByRole("button", { name: "Save view" }).count()).toBe(0);
    await rail(page).getByRole("combobox", { name: "Search" }).fill("tracked");
    await page.getByRole("button", { name: "Save view" }).waitFor();
    await saveView(page, "Tracked things");
    await rail(page).getByRole("link", { name: "Tracked things" }).waitFor();
  });

  // An earlier layout put the header and toolbar in the list's column too, so they jumped whenever the layout
  // changed. Now one frame holds every layout: it's centred already, so none sits narrower in it.
  test("the header and toolbar never move between layouts, and every layout fills the frame under them", async () => {
    const top = await app.api.create({ title: "Wide or not", body: "", tags: [] });
    await app.api.create({ title: "Under it", body: "", tags: [], parent_id: top.id });
    const page = await app.open(1280);
    const frame = () =>
      Promise.all([
        box(page, "[data-slot=pad-page-header] h1"),
        box(page, "[data-slot=pad-page-toolbar]"),
        box(page, "[data-slot=pad-page-toolbar] [role=radiogroup][aria-label=Layout]"),
      ]);
    /** The body's edges are the toolbar's: the layout fills the frame. */
    const fills = async () => {
      const [body, bar] = [
        (await box(page, "[data-slot=pad-page-body]"))!,
        (await box(page, "[data-slot=pad-page-toolbar]"))!,
      ];
      expect(Math.abs(body.left - bar.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(body.right - bar.right)).toBeLessThanOrEqual(1);
    };
    const layouts = [
      ["List", "list"],
      ["Grid", "grid"],
      ["Table", "table"],
      ["Board", "board"],
      ["Pages", "pages"],
    ] as const;
    const first = await frame();
    for (const [name, layout] of layouts) {
      await page.getByRole("radio", { name }).click();
      await page.locator(`nav[aria-label=Notes][data-layout=${layout}]`).waitFor();
      expect(await frame()).toEqual(first);
      await fills();
    }
    // The toolbar spans the canvas beside the rail, whatever is shown under it.
    expect(first[1]!.width).toBeGreaterThan(900);

    // On a large screen the frame fills the canvas beside the rail rather than capping and
    // centring; every layout stretches cleanly across it.
    await page.setViewportSize({ width: 2560, height: 1440 });
    const main = (await box(page, "[data-slot=pad-page]"))!;
    const wide = (await box(page, "[data-slot=pad-page-toolbar]"))!;
    expect(wide.width).toBeGreaterThan(1800);
    expect(Math.abs(wide.left - main.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(wide.right - main.right)).toBeLessThanOrEqual(1);
    for (const [name, layout] of layouts) {
      await page.getByRole("radio", { name }).click();
      await page.locator(`nav[aria-label=Notes][data-layout=${layout}]`).waitFor();
      await fills();
    }
  });

  test("the table is one framed sheet, and the pages are framed rows under a labelled section", async () => {
    const top = await app.api.create({ title: "Framed page", body: "", tags: ["sheet"] });
    await app.api.create({ title: "Framed child", body: "", tags: [], parent_id: top.id });
    const page = await app.open(1280, "/?layout=table&q=%23sheet");
    await page.locator("nav[aria-label=Notes][data-layout=table]").waitFor();
    const table = await page.evaluate(() => {
      const sheet = document.querySelector("[data-slot=pad-table]")!;
      const s = getComputedStyle(sheet);
      const th = getComputedStyle(sheet.querySelector("th [data-slot=pad-section-label]")!);
      const head = getComputedStyle(sheet.querySelector("thead tr")!);
      const card = getComputedStyle(document.querySelector("[data-slot=pad-page-body]")!);
      return {
        border: s.borderTopWidth,
        radius: parseFloat(s.borderTopLeftRadius),
        background: s.backgroundColor,
        page: card.backgroundColor,
        headBackground: head.backgroundColor,
        transform: th.textTransform,
        tag:
          sheet.querySelector("td[data-column=tags] [data-slot=pad-meta-badge]")?.textContent ??
          null,
      };
    });
    expect(table.border).toBe("1px");
    expect(table.radius).toBeGreaterThan(0);
    // A card's surface on the page, the column names on a muted band, in capitals.
    expect(table.background).not.toBe(table.page);
    expect(table.headBackground).not.toBe(table.background);
    expect(table.transform).toBe("uppercase");
    expect(table.tag).toBe("#sheet");

    await page.getByRole("radio", { name: "Pages" }).click();
    const tree = page.getByRole("region", { name: /^Pages/ });
    await tree.getByRole("list", { name: "Pages" }).waitFor();
    const node = tree.locator("[data-slot=pad-row]").filter({ hasText: "Framed page" });
    expect(await node.textContent()).toContain("1 page");
    const framed = await node.evaluate((el) => {
      const s = getComputedStyle(el);
      return { border: s.borderTopWidth, color: s.borderTopColor, transparent: "rgba(0, 0, 0, 0)" };
    });
    expect(framed.border).toBe("1px");
    expect(framed.color).not.toBe(framed.transparent);
  });

  test("grid cards in a row are one height, their meta at the bottom in two lines at most", async () => {
    await app.api.create({ title: "Short", body: "x", tags: ["cards"] });
    await app.api.create({
      title: "A card with a much longer title that wraps over two lines at least",
      body: "- [ ] a\n- [x] b\n\nA longer preview of what the note says, which takes a few lines.",
      tags: ["cards", "one", "two", "three"],
    });
    const page = await app.open(1280, "/?layout=grid&q=%23cards");
    await page.locator("nav[aria-label=Notes][data-layout=grid]").waitFor();
    const cards = await page.evaluate(() =>
      [...document.querySelectorAll("nav[aria-label=Notes] [data-slot=pad-card]")].map((c) => {
        const r = c.getBoundingClientRect();
        const meta = c.querySelector("[data-card-meta]")?.getBoundingClientRect();
        return {
          top: Math.round(r.top),
          height: Math.round(r.height),
          gap: meta ? Math.round(r.bottom - meta.bottom) : null,
          text: c.textContent ?? "",
        };
      }),
    );
    expect(cards.length).toBe(2);
    expect(cards[0]!.top).toBe(cards[1]!.top);
    expect(cards[0]!.height).toBe(cards[1]!.height);
    expect(cards[0]!.gap).toBe(cards[1]!.gap);
    // Two tags shown, the rest counted.
    const long = cards.find((c) => c.text.includes("longer title"))!;
    expect(long.text).toContain("+2");
    expect(long.text).toContain("1/2");
  });
});
