// A view's properties and deadline (shared/layouts.ts LAYOUTS_VERSION 4) in a real browser:
// chosen in the toolbar, shown as table columns and as labelled values, deadlines highlighted.
import { expect, test } from "bun:test";

import { describeE2E, eventually, row, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describeE2E("view properties", () => {
  const app = useApp();

  const seed = async (suffix = "") => {
    await app.api.create({
      title: `Late invoice${suffix}`,
      body: "x",
      tags: ["ledger", "amount:brl-250", `due:${day(-30)}`, "status:doing"],
    });
    await app.api.create({
      title: `Soon invoice${suffix}`,
      body: "x",
      tags: ["ledger", "amount:brl-80", `due:${day(1)}`, "status:doing"],
    });
    await app.api.create({
      title: `Far invoice${suffix}`,
      body: "x",
      tags: ["ledger", "amount:brl-10", `due:${day(60)}`, "status:todo"],
    });
    await app.api.create({
      title: `Paid invoice${suffix}`,
      body: "x",
      tags: ["ledger", "amount:brl-5", `due:${day(-30)}`, "status:done"],
    });
  };

  const choose = async (page: Page) => {
    await page.getByRole("button", { name: "Properties", exact: true }).click();
    const list = page.getByRole("group", { name: "Properties in use" });
    await list.getByRole("button", { name: /^due/ }).click();
    await list.getByRole("button", { name: /^amount/ }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /^Deadline/ }).click();
    await page.getByRole("radio", { name: "due" }).click();
  };

  test("the table shows a column per property, numbers on the right, deadlines highlighted", async () => {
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
    const cell = (title: string) => tableRow(title).locator("[data-deadline]");
    await eventually(async () =>
      expect(await cell("Late invoice").getAttribute("data-deadline")).toBe("overdue"),
    );
    expect(await cell("Soon invoice").getAttribute("data-deadline")).toBe("close");
    expect(await cell("Far invoice").count()).toBe(0);
    // A note in the done column keeps its past date unhighlighted.
    expect(await cell("Paid invoice").count()).toBe(0);
    const align = await tableRow("Late invoice")
      .locator("td[data-column='property:amount']")
      .evaluate((td) => getComputedStyle(td).textAlign);
    expect(align).toBe("right");
  });

  test("the list shows each property as a labelled value, the deadline highlighted", async () => {
    await seed(" list");
    const page = await app.open(1280, "/?q=%23ledger");
    await choose(page);
    const late = row(page, "Late invoice list");
    await eventually(async () => expect(await late.textContent()).toContain("amount"));
    expect(await late.locator("[data-deadline=overdue]").count()).toBe(1);
    // Said in words as well as colour, and not repeated as tags.
    expect(await late.textContent()).toContain("overdue");
    expect(await row(page, "Soon invoice list").textContent()).toContain("due soon");
    expect(await late.textContent()).not.toContain("#due:");
    expect(await row(page, "Paid invoice list").locator("[data-deadline]").count()).toBe(0);
  });
});
