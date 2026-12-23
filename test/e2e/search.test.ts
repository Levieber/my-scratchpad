// The search box's operators: typing suggests them, a tag prefix with its values and counts,
// a page for `in:` by its title, and what was typed shows as chips a press takes out.
import { expect } from "bun:test";

import { describeE2E, eventually, row, test, useApp, violations } from "@test/e2e/support";
import type { Page } from "playwright-core";

const box = (page: Page) => page.getByRole("combobox", { name: "Search" });
const suggestions = (page: Page) => page.getByRole("option");
const operators = (page: Page) => page.getByRole("group", { name: "Operators" });

describeE2E("search operators", () => {
  const app = useApp();

  test("what a search gets wrong is told once the typing stops", async () => {
    const context = await app.context(320, "pt-BR");
    const page = await context.newPage();
    await page.goto("/notes");
    const told = page.getByRole("status").filter({ hasText: "Did you mean" });
    const search = page.getByRole("combobox").first();
    await search.click();
    // Half typed: nothing is wrong yet, however long it stays so.
    await search.pressSequentially("milk #due<");
    await page.waitForTimeout(1_200);
    expect(await page.locator("[data-slot=pad-query-problems]").first().textContent()).toBe("");
    await search.fill("autor:bob");
    await told.first().waitFor();
    expect(await told.first().locator("[lang=en]").textContent()).toContain(
      'Did you mean "author:"?',
    );
    expect(await violations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await search.fill("author:bob");
    await eventually(async () => expect(await told.count()).toBe(0));
  }, 30_000);

  test("a tag prefix is suggested with its values, picked by keyboard, and shown as a chip", async () => {
    await app.api.create({ title: "Renew insurance", tags: ["status:todo"] });
    await app.api.create({ title: "Email testers", tags: ["status:doing"] });
    await app.api.create({ title: "Unsorted", tags: ["inbox"] });
    const page = await app.open(1280);

    await box(page).click();
    await box(page).pressSequentially("#sta");
    await eventually(async () =>
      expect(await suggestions(page).first().textContent()).toContain("#status:*"),
    );
    expect(await suggestions(page).first().textContent()).toContain("2 values");

    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    expect(await box(page).inputValue()).toBe("#status:* ");
    // One wait for the whole filtered list: typing "#sta" may have listed that tag's notes, none,
    // which has no "Unsorted" either.
    await eventually(async () =>
      expect({
        outside: await row(page, "Unsorted").count(),
        within: await row(page, "Renew insurance").count(),
      }).toEqual({ outside: 0, within: 1 }),
    );

    const chip = operators(page).getByRole("button", { name: "Remove: any status" });
    await chip.click();
    expect(await box(page).inputValue()).toBe("");
    expect(await operators(page).count()).toBe(0);
  }, 20_000);

  test("in: finds a page by title, writes its id, and lists what is under it at any depth", async () => {
    const home = await app.api.create({ title: "Home renovation" });
    const kitchen = await app.api.create({ title: "Kitchen", parent_id: home.id });
    await app.api.create({ title: "Paint the wall", parent_id: kitchen.id });
    await app.api.create({ title: "Not under it" });
    const page = await app.open(1280);

    await box(page).click();
    await box(page).pressSequentially("in:reno");
    const option = suggestions(page).filter({ hasText: "Home renovation" });
    await eventually(async () => expect(await option.count()).toBe(1));
    await option.click();
    expect(await box(page).inputValue()).toBe(`in:${home.id} `);

    // One wait for the whole filtered list: an empty list, between the old one and the new, also
    // has no "Not under it".
    await eventually(async () =>
      expect({
        outside: await row(page, "Not under it").count(),
        under: await row(page, "Paint the wall").count(),
        page: await row(page, "Kitchen").count(),
      }).toEqual({ outside: 0, under: 1, page: 1 }),
    );
    await eventually(async () =>
      expect(
        await operators(page).getByRole("button", { name: "Remove: in Home renovation" }).count(),
      ).toBe(1),
    );
  }, 20_000);

  test("an exclusion typed in the box is a struck-through chip", async () => {
    const page = await app.open(1280, `/?q=${encodeURIComponent("-#log -#reference")}`);
    const chips = operators(page).getByRole("button");
    await eventually(async () =>
      expect(
        await chips.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))),
      ).toEqual(["Remove: without #log", "Remove: without #reference"]),
    );
  });

  test("the search combobox closes immediately when focus leaves the input", async () => {
    await app.api.create({ title: "Tagged", tags: ["status:todo"] });
    const page = await app.open(1280);

    await box(page).click();
    await box(page).pressSequentially("#sta");
    await suggestions(page).first().waitFor();

    // Tabbing away closes the suggestion popup immediately.
    await page.keyboard.press("Tab");
    await page
      .locator('[data-slot="pad-combobox-content"]')
      .first()
      .waitFor({ state: "detached", timeout: 1000 });
    expect(await page.locator('[data-slot="pad-combobox-content"]').count()).toBe(0);
  });
});
