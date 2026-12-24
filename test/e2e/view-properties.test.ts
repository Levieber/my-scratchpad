// A view's properties and highlight rules (views/domain/layouts.ts LAYOUTS_VERSION 4) in a real browser:
// chosen in the toolbar, shown as table columns and as labelled values, values highlighted by rules.
import { expect } from "bun:test";

import { describeE2E, eventually, row, test, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describeE2E("view properties", () => {
  const app = useApp();

  const seed = async (suffix = "") => {
    await app.api.create({
      title: `Late invoice${suffix}`,
      body: "x",
      tags: ["ledger", "amount:brl250", `due:${day(-30)}`, "status:doing"],
    });
    await app.api.create({
      title: `Soon invoice${suffix}`,
      body: "x",
      tags: ["ledger", "amount:brl80", `due:${day(1)}`, "status:doing"],
    });
    await app.api.create({
      title: `Far invoice${suffix}`,
      body: "x",
      tags: ["ledger", "amount:brl10", `due:${day(60)}`, "status:todo"],
    });
    await app.api.create({
      title: `Paid invoice${suffix}`,
      body: "x",
      tags: ["ledger", "amount:brl5", `due:${day(-30)}`, "status:done"],
    });
  };

  const choose = async (page: Page) => {
    await page.getByRole("button", { name: "Properties", exact: true }).click();
    const list = page.getByRole("group", { name: "Properties in use" });
    await list.getByRole("button", { name: /^due/ }).click();
    await list.getByRole("button", { name: /^amount/ }).click();
    // The same chip holds the highlight rules, on its other tab.
    await page.getByRole("tab", { name: "Highlights" }).click();
    const rules = page.getByRole("dialog", { name: "Properties and highlights" });
    for (const [at, when, label] of [
      [1, "due<today", "overdue"],
      [2, "due<=3d", "due soon"],
    ] as const) {
      await rules.getByRole("button", { name: "Add rule" }).click();
      const rule = rules.getByRole("group", { name: `Rule ${at}` });
      await rule.getByRole("textbox", { name: "When" }).fill(when);
      await rule.getByRole("textbox", { name: "Label" }).fill(label);
      if (at === 2) await rule.getByRole("radio", { name: "Warning" }).click();
    }
    await rules.getByRole("button", { name: "Apply" }).click();
  };

  test("the table shows a column per property, numbers on the right, values highlighted by rules", async () => {
    await seed();
    const page = await app.open(1280, "/?q=%23ledger");
    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Table" })
      .click();
    await choose(page);
    const headers = page.getByRole("columnheader");
    await eventually(async () => expect(await headers.allTextContents()).toContain("amount"));
    expect((await headers.allTextContents()).slice(0, 3).join("|")).toContain("due");

    const tableRow = (title: string) => page.getByRole("row").filter({ hasText: title });
    const cell = (title: string) => tableRow(title).locator("[data-highlight]");
    await eventually(async () =>
      expect(await cell("Late invoice").getAttribute("data-highlight")).toBe("danger"),
    );
    expect(await cell("Soon invoice").getAttribute("data-highlight")).toBe("warning");
    expect(await cell("Far invoice").count()).toBe(0);
    // A note in the done column keeps its past date unhighlighted.
    expect(await cell("Paid invoice").count()).toBe(0);
    const align = await tableRow("Late invoice")
      .locator("td[data-column='property:amount']")
      .evaluate((td) => getComputedStyle(td).textAlign);
    expect(align).toBe("right");
  });

  test("the list shows each property as a labelled value, a rule's highlight", async () => {
    await seed(" list");
    const page = await app.open(1280, "/?q=%23ledger");
    await choose(page);
    const late = row(page, "Late invoice list");
    await eventually(async () => expect(await late.textContent()).toContain("amount"));
    expect(await late.locator("[data-highlight=danger]").count()).toBe(1);
    // Said in words as well as colour, and not repeated as tags.
    expect(await late.textContent()).toContain("overdue");
    expect(await row(page, "Soon invoice list").textContent()).toContain("due soon");
    expect(await late.textContent()).not.toContain("#due:");
    expect(await row(page, "Paid invoice list").locator("[data-highlight]").count()).toBe(0);
  });

  test("a note's badges are one height, a highlight's on one line, in the list and on a board's card", async () => {
    const note = await app.api.create({
      title: "Badged invoice",
      body: "x",
      tags: ["ledger", "amount:brl250", `due:${day(-30)}`, "status:doing"],
    });
    // An agent's edit gives it the author badge beside the highlight.
    await app.api.update(note.id, { body: "y" }, "ida");
    const page = await app.open(1280, "/?q=%23ledger");
    await choose(page);
    const heights = (selector: string) =>
      page
        .locator(selector)
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    const badges = "[data-slot=pad-meta-badge], [data-highlight]";
    await eventually(async () => expect((await heights(badges)).length).toBeGreaterThan(0));
    expect(new Set(await heights(badges)).size).toBe(1);
    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Board" })
      .click();
    await eventually(async () => expect((await heights(badges)).length).toBeGreaterThan(0));
    expect(new Set(await heights(badges)).size).toBe(1);
    // However narrow the card, the value is what gives way: the label says the state in words.
    await page.setViewportSize({ width: 320, height: 800 });
    const chip = page.locator("[data-highlight=danger]").first();
    await eventually(async () =>
      expect(
        await chip.evaluate((el) => {
          el.style.width = "9rem";
          const label = el.lastElementChild!.getBoundingClientRect();
          return label.right <= el.getBoundingClientRect().right + 0.5 && label.width > 0;
        }),
      ).toBe(true),
    );
    expect(await chip.textContent()).toContain("overdue");
  });

  test("a table keeps to the columns its view chooses, the title and properties among them", async () => {
    await seed(" cols");
    const page = await app.open(1280, "/?q=%23ledger");
    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Table" })
      .click();
    await choose(page);
    const headers = page.getByRole("columnheader");
    await eventually(async () => expect(await headers.allTextContents()).toContain("Author"));
    await page.getByRole("button", { name: "Table columns", exact: true }).click();
    const list = page.getByRole("group", { name: "Columns" });
    for (const name of ["Tags", "Author", "Progress"])
      await list.getByRole("button", { name }).click();
    await page.keyboard.press("Escape");
    await eventually(async () => {
      const text = (await headers.allTextContents()).join("|").toLowerCase();
      expect(text).toContain("amount");
      expect(text).toContain("updated");
      for (const gone of ["author", "tags", "progress"]) expect(text).not.toContain(gone);
    });
  });
});
