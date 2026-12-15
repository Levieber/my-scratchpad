// The busy workspace's Spaces, hubs, Home and boards: what there is most of keeps to a few, or to its
// own room, with the rest a press away. Apart from busy.test.ts so the two run side by side.
import { beforeAll, expect, test } from "bun:test";

import { type Busy, seedBusy } from "@test/e2e/busy-seed";
import { describeE2E, eventually, settled, useApp, violations } from "@test/e2e/support";
import type { Locator, Page } from "playwright-core";

describeE2E("a busy workspace", () => {
  const app = useApp();
  let busy: Busy;
  beforeAll(async () => {
    busy = await seedBusy(app.call);
  }, 30_000);

  for (const [width, height] of [
    [320, 568],
    [1280, 800],
  ] as const)
    test(`at ${width} px: a Space is picked from a chip that finds it by typing, and every Space given back`, async () => {
      // In no Space, so that is a choice too.
      await app.api.create({ title: `Loose at ${width}` });
      const page = await app.open(width);
      await page.setViewportSize({ width, height });
      const toolbar = page.getByRole("group", { name: "Filters and layout" });
      const chip = toolbar.getByRole("button", { name: /^Space/ });
      const picker = page.getByRole("dialog", { name: "Pick a Space" });
      const says = (text: string) =>
        eventually(async () => expect(await chip.textContent()).toBe(text));
      await says("Space:All");
      expect(await toolbar.getByRole("radiogroup", { name: "Space" }).count()).toBe(0);

      // On a wide screen the toolbar's tracks are on one line; a phone keeps room for its list.
      const boxOf = async (l: Locator) => (await l.boundingBox())!;
      const author = await boxOf(toolbar.getByRole("radiogroup", { name: "Author" }));
      const onItsLine = async (l: Locator) => {
        const { y, height: tall } = await boxOf(l);
        return Math.abs(y + tall / 2 - (author.y + author.height / 2)) <= 2;
      };
      if (width === 1280)
        expect([
          await onItsLine(chip),
          await onItsLine(toolbar.getByRole("radiogroup", { name: "Layout" })),
        ]).toEqual([true, true]);
      else expect((await boxOf(toolbar)).height).toBeLessThanOrEqual(height / 3);
      expect(await violations(page)).toEqual([]);

      await chip.click();
      const choices = () => picker.getByRole("radio").allTextContents();
      await picker.waitFor();
      const all = await choices();
      expect([all.length, all[0], all.at(-1)]).toEqual([12, "All spaces", "No space"]);
      expect(await violations(page)).toEqual([]);
      const room = await boxOf(picker);
      expect([room.x >= 0, room.x + room.width <= width, room.y + room.height <= height]).toEqual([
        true,
        true,
        true,
      ]);
      const find = picker.getByRole("searchbox", { name: "Find a Space" });
      await find.fill("ENGIN");
      await eventually(async () =>
        expect(await choices()).toEqual(["All spaces", "Engineering", "No space"]),
      );
      await picker.getByRole("radio", { name: "Engineering" }).click();
      await picker.waitFor({ state: "detached" });
      await says("Space:Engineering");
      const space = () => new URL(page.url()).searchParams.get("space");
      await eventually(() => expect(space()).toBe(busy.hub.id));
      expect(await violations(page)).toEqual([]);
      if (width === 1280)
        expect(await onItsLine(toolbar.getByRole("radiogroup", { name: "Layout" }))).toBe(true);

      // From the keyboard: what is typed is gone, Enter picks the first found, and the arrows
      // choose with the picker still there.
      await chip.focus();
      await page.keyboard.press("Enter");
      await find.waitFor();
      expect(await find.inputValue()).toBe("");
      await find.fill("no space is called this");
      await picker.getByText("No Space is called").waitFor();
      await find.fill("trav");
      // An Enter that ends an IME's composing is the IME's.
      await find.evaluate((el) =>
        el.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true }),
        ),
      );
      await settled(page);
      expect(await picker.isVisible()).toBe(true);
      await find.press("Enter");
      await picker.waitFor({ state: "detached" });
      await says("Space:Travel Planning");
      await chip.click();
      await picker.getByRole("radio", { name: "Travel Planning" }).focus();
      await page.keyboard.press("ArrowDown");
      await says("Space:No space");
      await page.keyboard.press("ArrowDown");
      await says("Space:All");
      await page.keyboard.press("Enter");
      await picker.waitFor({ state: "detached" });
      expect(await chip.evaluate((el) => el === document.activeElement)).toBe(true);
      await eventually(() => expect(space()).toBeNull());
    }, 30_000);

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [721, 800],
    [1280, 800],
  ] as const)
    test(`at ${width} px: a hub's subpages and what links to it lead with their counts, both in sight`, async () => {
      const page = await app.open(width, `/notes?note=${busy.hub.id}`);
      await page.setViewportSize({ width, height });
      const area = page.locator("[data-slot=pad-note-links]");
      const part = (name: string) => area.getByRole("navigation", { name, exact: true });
      const subpages = part("Subpages");
      const linked = part("Linked from");
      const notes = (nav: Locator) => nav.locator("button[data-slot=pad-quiet-link]").count();
      await linked.getByRole("heading").waitFor();
      await subpages.getByRole("heading").waitFor();
      const said = async (nav: Locator) =>
        (await nav.getByRole("heading").textContent())!.match(/^(.*) · (\d+)$/)!.slice(1);
      const [label, under] = await said(subpages);
      const [from, back] = await said(linked);
      expect([label, from]).toEqual(["Subpages", "Linked from"]);
      expect(Math.min(Number(under), Number(back))).toBeGreaterThan(30);

      /** Whether `l` is whole in the area's sight, unscrolled. */
      const inSight = async (l: Locator) => {
        const [outer, inner] = [(await area.boundingBox())!, (await l.boundingBox())!];
        return inner.y >= outer.y && inner.y + inner.height <= outer.y + outer.height;
      };
      for (const l of [
        subpages.getByRole("button", { name: "Subpage" }),
        subpages.getByRole("link", { name: "Open in list →" }),
        subpages.getByRole("button", { name: `Show all ${under}` }),
        linked.getByRole("heading"),
      ])
        expect(await inSight(l)).toBe(true);
      const few = width >= 721 ? 8 : 4;
      expect([await notes(subpages), await notes(linked)]).toEqual([few, few]);
      expect(await violations(page)).toEqual([]);

      // What it does is the same at any width: the rest at one of each.
      if (width === 320 || width === 721) return;
      const all = subpages.getByRole("button", { name: `Show all ${under}` });
      await all.focus();
      await page.keyboard.press("Enter");
      await eventually(async () => expect(await notes(subpages)).toBe(Number(under)));
      const less = subpages.getByRole("button", { name: "Show less" });
      expect(await less.getAttribute("aria-expanded")).toBe("true");
      // The focus stays, the other list as it was, and the area no taller than its share.
      expect(await less.evaluate((el) => el === document.activeElement)).toBe(true);
      expect(await notes(linked)).toBe(few);
      expect((await area.boundingBox())!.height).toBeLessThanOrEqual(height * 0.3 + 1);
      expect(await violations(page)).toEqual([]);

      // Another note starts again from a few.
      await subpages.getByRole("button", { name: "Architecture decisions", exact: true }).click();
      await subpages.getByRole("button", { name: /details$/ }).waitFor();
      await page.goBack();
      await all.waitFor();

      const list = subpages.getByRole("link", { name: "Open in list →" });
      expect(await list.getAttribute("href")).toBe(`/notes?q=in%3A${busy.hub.id}&layout=list`);
      await list.click();
      await eventually(() => {
        const at = new URL(page.url());
        expect([at.pathname, at.searchParams.get("q"), at.searchParams.get("layout")]).toEqual([
          "/notes",
          `in:${busy.hub.id}`,
          "list",
        ]);
      });
    }, 30_000);

  for (const [width, height, few] of [
    [390, 844, 4],
    [1280, 800, 8],
  ] as const)
    test(`at ${width} px: Home shows ${few} Spaces and ${few} views, the rest one press away, and Recent near`, async () => {
      const page = await app.open(width, "/");
      await page.setViewportSize({ width, height });
      const section = (name: string) => page.getByRole("region", { name, exact: true });
      const links = (name: string) => section(name).getByRole("link").count();
      const recent = section("Recent");
      await recent.getByRole("listitem").first().waitFor();
      await section("Spaces").getByRole("link").first().waitFor();
      // All notes, then the saved views.
      const counts = async () => [await links("Spaces"), await links("Views")];
      await eventually(async () => expect(await counts()).toEqual([few, few + 1]));
      const top = async () => Math.round((await recent.boundingBox())!.y);
      const near = await top();
      expect(near).toBeLessThan(height);

      const spaces = await app.call<{ title: string }[]>("GET", "/api/spaces");
      const views = await app.call<{ name: string }[]>("GET", "/api/views");
      for (const [name, all, label] of [
        ["Spaces", spaces.map((s) => s.title), `Show all ${spaces.length} spaces`],
        ["Views", ["All notes", ...views.map((v) => v.name)], `Show all ${views.length} views`],
      ] as const) {
        const shown = () => section(name).getByRole("link").allTextContents();
        const before = await shown();
        // The first of them, in the order they come.
        expect(before).toEqual(all.slice(0, before.length));
        await section(name).getByRole("button", { name: label }).focus();
        await page.keyboard.press("Enter");
        await eventually(async () => expect(await shown()).toEqual([...all]));
        const fewer = section(name).getByRole("button", { name: "Show fewer" });
        expect(await fewer.evaluate((el) => el === document.activeElement)).toBe(true);
        expect(await violations(page)).toEqual([]);
        await page.keyboard.press("Enter");
        await eventually(async () => expect(await shown()).toEqual(before));
      }
      expect(await top()).toBe(near);

      // Gone somewhere and back, it starts again from a few.
      await section("Spaces")
        .getByRole("button", { name: /^Show all/ })
        .click();
      await page.goto("/notes");
      await page.goBack();
      await eventually(async () => expect(await counts()).toEqual([few, few + 1]));
    }, 30_000);

  /** The board: what scrolls sideways, and each column's cards. */
  const boardOf = (page: Page) => page.locator("[data-slot=pad-board]");
  const cardsIn = (page: Page, column: string) =>
    boardOf(page)
      .getByRole("region", { name: column, exact: true })
      .first()
      .locator("[data-slot=pad-board-cards]");

  for (const name of ["board", "swimlanes"] as const)
    test(`a ${name} of six columns keeps its headings and its sideways scrollbar in sight`, async () => {
      const page = await app.open(1280, `/notes?view=${encodeURIComponent(busy[name])}`);
      await page.setViewportSize({ width: 1280, height: 600 });
      const notes = page.getByRole("navigation", { name: "Notes" });
      await notes.getByText("Fix the kitchen tap").waitFor();
      const board = boardOf(page);
      const measure = () =>
        board.evaluate((found) => {
          const el = found as HTMLElement;
          const body = el.closest("[data-slot=pad-page-body]")!;
          const { bottom } = el.getBoundingClientRect();
          return {
            inSight: bottom <= body.getBoundingClientRect().bottom && bottom > innerHeight - 60,
            sideways: el.scrollWidth > el.clientWidth,
            // The scrollbar is drawn, at its bottom.
            bar: el.offsetHeight > el.clientHeight,
            bodyScrolls: body.scrollHeight > body.clientHeight,
          };
        });
      expect(await measure()).toEqual({
        inSight: true,
        sideways: true,
        bar: true,
        bodyScrolls: false,
      });

      // Down a column, or all the lanes, its headings stay where they were.
      const heading = notes.getByRole("heading", { name: /^Todo/ });
      const at = (await heading.boundingBox())!.y;
      const scroller = name === "board" ? cardsIn(page, "Todo") : board;
      await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await eventually(async () =>
        expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100),
      );
      expect((await heading.boundingBox())!.y).toBe(at);
      if (name === "board")
        expect(await cardsIn(page, "Doing").evaluate((el) => el.scrollTop)).toBe(0);

      // Sideways to the last column, whole, its own heading over it.
      await board.evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollTop));
      const done = notes.getByRole("heading", { name: /^Done/ });
      await eventually(async () => {
        const box = (await done.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(1280);
      });
      const covered = await done.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return !el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      });
      expect(covered).toBe(false);
      expect(await violations(page)).toEqual([]);
    }, 30_000);

  test("a phone's board stacks its columns, and a board inside a note wraps them: neither scrolls apart", async () => {
    const note = await app.api.create({
      title: "Board inside",
      body: `\`\`\`pad-view\nquery: "#task"\nlayout: board\n\`\`\``,
    });
    for (const [width, path] of [
      [390, `/notes?view=${encodeURIComponent(busy.board)}`],
      [1280, `/notes?note=${note.id}`],
    ] as const) {
      const page = await app.open(width, path);
      const cards = page.locator("[data-slot=pad-board-cards]");
      await cards.getByRole("listitem").first().waitFor();
      const apart = await cards.evaluateAll(
        (els) => els.filter((el) => getComputedStyle(el).overflowY !== "visible").length,
      );
      expect({ width, apart }).toEqual({ width, apart: 0 });
      expect(await violations(page)).toEqual([]);
    }
  });

  test("a board's columns load more as one nears its end, not all at once, and come back where they were", async () => {
    await Promise.all(
      Array.from({ length: 120 }, (_, i) =>
        app.api.create({
          title: `Card ${i}`,
          tags: ["many-cards", `status:${i % 4 ? "todo" : "doing"}`],
        }),
      ),
    );
    const page = await app.open(1280, "/notes?q=%23many-cards&layout=board");
    const count = () => page.locator("[data-slot=pad-board-cards] > li").count();
    await eventually(async () => expect(await count()).toBe(50));
    await settled(page);
    expect(await count()).toBe(50);
    const todo = cardsIn(page, "Todo");
    const end = () => todo.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await end();
    await eventually(async () => expect(await count()).toBe(100));
    await end();
    await eventually(async () => expect(await count()).toBe(120));
    expect(await page.getByRole("button", { name: "Load more" }).count()).toBe(0);

    // A note opened from it and closed again: the column is where it was.
    const place = await todo.evaluate((el) => {
      el.scrollTo(0, 1200);
      return el.scrollTop;
    });
    await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-slot=pad-board-cards]")][0]!
        .querySelectorAll("button")[0]!
        .click(),
    );
    await page.getByPlaceholder("Title").waitFor();
    await page.getByRole("button", { name: "Back to list" }).click();
    await eventually(async () => expect(await todo.evaluate((el) => el.scrollTop)).toBe(place));
  }, 30_000);

  test("a board's columns load more while none has much left to scroll, one of them empty", async () => {
    await Promise.all(
      Array.from({ length: 60 }, (_, i) =>
        app.api.create({
          title: `Short ${i}`,
          tags: ["short-cards", `status:${i % 2 ? "todo" : "doing"}`],
        }),
      ),
    );
    const page = await (await app.context(1280)).newPage();
    // Tall enough for all its cards: there is no scrolling to ask for more with.
    await page.setViewportSize({ width: 1280, height: 4000 });
    await page.goto("/notes?q=%23short-cards&layout=board");
    const cards = page.locator("[data-slot=pad-board-cards] > li");
    await eventually(async () => expect(await cards.count()).toBe(60));
  }, 30_000);

  test("the Space picker stays, as it was opened, when what loaded past the first page offered its Spaces", async () => {
    for (let i = 0; i < 5; i++) {
      const space = await app.api.create({ title: `Far space ${i}`, tags: ["kind:space"] });
      await app.api.create({ title: `Far ${i}`, tags: ["far-spaces"], parent_id: space.id });
    }
    await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        app.api.create({ title: `Near ${i}`, tags: ["far-spaces"] }),
      ),
    );
    const page = await app.open(1280, "/notes?q=%23far-spaces&layout=list");
    const body = page.locator("[data-slot=pad-page-body]");
    const chip = page.getByRole("button", { name: /^Space:/ });
    const rows = page.getByRole("navigation", { name: "Notes" }).getByRole("listitem");
    await eventually(async () => expect(await rows.count()).toBe(50));
    await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await chip.click();
    const picker = page.getByRole("dialog", { name: "Pick a Space" });
    await picker.getByRole("radio", { name: "All spaces" }).focus();
    await page.keyboard.press("ArrowDown");
    await eventually(async () => expect(await chip.textContent()).toBe("Space:Far space 0"));
    await settled(page);
    expect(await picker.isVisible()).toBe(true);
    // Each Space it offered is still there to choose.
    expect(await picker.getByRole("radio", { name: /^Far space/ }).count()).toBe(5);
    await page.keyboard.press("Enter");
    await picker.waitFor({ state: "detached" });
    expect(await chip.evaluate((el) => el === document.activeElement)).toBe(true);
  }, 30_000);
});
