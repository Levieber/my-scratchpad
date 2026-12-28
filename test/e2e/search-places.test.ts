// The search box wherever it is (the rail, a page's toolbar, a phone's drawer), over every layout,
// view and page there is: a key redraws none of the notes, which would make typing slow on a phone,
// and then the notes narrow to what was typed. The layouts and pages are the app's own lists, so a
// new one is searched here too.
import { beforeAll, expect } from "bun:test";

import { openPages, openRail } from "@test/e2e/steps";
import { describeE2E, eventually, openNote, test, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

import { LAYOUT_KEYS } from "@/modules/views/domain/layouts";
import { PAGES } from "@/shared/domain/pages";

const box = (page: Page) => page.getByRole("combobox", { name: "Search" });
const notes = (page: Page) => page.locator("main [data-slot=pad-notes-region]");
const found = (page: Page) => notes(page).getByText("Distributed storage", { exact: true });
const other = (page: Page) => notes(page).getByText("Weekly groceries", { exact: true });

/** The notes, once a search for "storage" has narrowed them. */
const narrowed = (page: Page) =>
  eventually(async () =>
    expect({ found: await found(page).count(), other: await other(page).count() }).toEqual({
      found: 1,
      other: 0,
    }),
  );

/**
 * Types in the box, and answers what was drawn again among the notes: React gives an element it
 * draws new props, and keeps those of one it doesn't. All within one turn, so the pause that starts
 * a search can't come in between on a slow machine; and once the notes are still, as a key also
 * draws what was already waiting to be, such as the end of "Loading…", which isn't its doing.
 */
const redrawnWhileTyping = (page: Page) =>
  page.evaluate(async () => {
    const drawn = () =>
      [
        ...document.querySelectorAll(
          "main [data-slot=pad-notes-region], main [data-slot=pad-notes-region] *",
        ),
      ].map((el) => {
        const key = Object.keys(el).find((name) => name.startsWith("__reactProps$"));
        return { el, props: key && Reflect.get(el, key) };
      });
    const input = document.querySelector<HTMLInputElement>(
      'input[role=combobox][aria-label="Search"]',
    )!;
    const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;
    let before = drawn();
    for (let still = performance.now(); performance.now() - still < 150;) {
      await new Promise(requestAnimationFrame);
      const now = drawn();
      const same =
        now.length === before.length && now.every((d, i) => d.props === before[i]?.props);
      if (!same) still = performance.now();
      before = now;
    }
    for (const typed of ["s", "st", "sto", "stor", "stora", "storag", "storage"]) {
      value.set!.call(input, typed);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const after = new Map(drawn().map(({ el, props }) => [el, props]));
    return {
      typed: input.value,
      looked: before.length > 5,
      redrawn: before
        .filter(({ el, props }) => after.get(el) !== props)
        .map(({ el }) => el.getAttribute("data-slot") ?? el.tagName),
    };
  });
const NOTHING = { typed: "storage", looked: true, redrawn: [] };

/** Where the box is, and how to get to it there. */
const PLACES = {
  "the rail": { width: 1280, reach: async () => {} },
  "the toolbar, with the rail hidden": {
    width: 1280,
    reach: async (page: Page) => {
      await page.getByRole("button", { name: "Hide sidebar" }).click();
      await page.locator("main").getByRole("combobox", { name: "Search" }).waitFor();
    },
  },
  "a phone's toolbar": { width: 390, reach: async () => {} },
} as const;

describeE2E("the search box, wherever it is", () => {
  const app = useApp();
  let space = "";
  beforeAll(async () => {
    space = (await app.api.create({ title: "Work", tags: ["kind:space"] })).id;
    const pinned = await app.api.create({ title: "Pinned overview", tags: ["status:todo"] });
    await app.call("PUT", `/api/pins/${pinned.id}`);
    await app.api.create({
      title: "Distributed storage",
      tags: ["status:doing", "due:2030-01-02"],
      parent_id: space,
    });
    await app.api.create({ title: "Weekly groceries", tags: ["status:todo"], parent_id: space });
    await app.api.saveView({ name: "Statuses", query: "#status:*", layout: "board" });
    for (const tableNarrow of ["scroll", "stacked"])
      await app.api.saveView({
        name: `Table ${tableNarrow}`,
        query: `#status:* ${tableNarrow === "scroll" ? "-#log" : "-#reference"}`,
        layout: "table",
        options: { tableNarrow },
      });
  });

  for (const [place, { width, reach }] of Object.entries(PLACES))
    for (const layout of LAYOUT_KEYS)
      test(`in ${place}, over ${layout}: typing redraws no note, and then finds`, async () => {
        const page = await app.open(width, `/notes?layout=${layout}`);
        await reach(page);
        if (layout === "pages") await openPages(notes(page), ["Work"]);
        await other(page).first().waitFor();
        expect(await redrawnWhileTyping(page)).toEqual(NOTHING);
        await narrowed(page);
        await box(page).fill("");
        await other(page).first().waitFor();
      });

  for (const [what, address] of [
    ["a saved view", "/notes?view=Statuses"],
    ["a table that scrolls", "/notes?view=Table+scroll"],
    ["a stacked table", "/notes?view=Table+stacked"],
    ["a Space", () => `/notes?space=${space}`],
    ["a sorted list", "/notes?sort=title"],
    ["a search with nothing in common", "/notes?q=groceries"],
  ] as const)
    for (const width of [390, 1280])
      test(`over ${what}, at ${width} px: typing redraws no note, and then finds`, async () => {
        const page = await app.open(width, typeof address === "string" ? address : address());
        await other(page).first().waitFor();
        const { looked, redrawn } = await redrawnWhileTyping(page);
        expect({ looked, redrawn }).toEqual({ looked: true, redrawn: [] });
        await narrowed(page);
      });

  test("an order chosen while typing over a saved view is the new search's, not the view's", async () => {
    const context = await app.context(1280);
    const page = await context.newPage();
    await page.clock.install();
    await page.goto("/notes?view=Statuses");
    await other(page).first().waitFor();
    // The pause that starts a search never ends, so the view's notes are still the ones shown.
    await page.clock.pauseAt(Date.now() + 60_000);
    await box(page).fill("storage");
    await page.getByRole("button", { name: /^Sort/ }).click();
    const orders = page.getByRole("dialog", { name: "Sort order" });
    await orders.getByRole("radio", { name: "Title" }).click();
    expect(await box(page).inputValue()).toBe("storage");
    await page.clock.resume();
    await narrowed(page);
    const views = await app.call<{ name: string; options: object }[]>("GET", "/api/views");
    expect(views.find((view) => view.name === "Statuses")!.options).toEqual({});
  });

  for (const [name, path] of Object.entries(PAGES)) {
    test(`from ${name}, in the rail: typing shows the notes it finds`, async () => {
      const page = await app.open(1280, path);
      await box(page).pressSequentially("storage");
      await narrowed(page);
      expect(await box(page).inputValue()).toBe("storage");
    });

    test(`from ${name}, in a phone's drawer: Enter closes it on the notes it finds`, async () => {
      const page = await app.open(390, path);
      const drawer = await openRail(page);
      const search = drawer.getByRole("combobox", { name: "Search" });
      await search.pressSequentially("storage");
      await search.press("Enter");
      await drawer.waitFor({ state: "hidden" });
      await narrowed(page);
    });
  }

  test("from an open note, in the rail: typing closes it on the notes it finds", async () => {
    const page = await app.open(1280);
    await openNote(page, "Weekly groceries");
    await box(page).pressSequentially("storage");
    await narrowed(page);
  });
});
