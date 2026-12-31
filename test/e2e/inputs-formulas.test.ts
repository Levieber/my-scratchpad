// Per-note formulas and a note's `pad-input` values in a real browser: a formula as a column, an
// input edited in Read view (alone or in a row with another) and kept by rewriting the note.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, test, useApp } from "@test/e2e/support";

describeE2E("inputs and formulas", () => {
  const app = useApp();

  test("a saved view's formula is a column and its total, with no field above the view", async () => {
    await app.api.create({ title: "Lunch", body: "x", tags: ["tab", "amount:usd10"] });
    await app.api.create({ title: "Taxi", body: "x", tags: ["tab", "amount:usd20"] });
    await app.api.saveView({
      name: "Tab doubled",
      query: "#tab",
      layout: "table",
      options: {
        properties: ["amount", "doubled"],
        formulas: ["doubled = number(amount) * 2"],
        totals: ["Sum doubled = sum(doubled)"],
      },
    });
    const page = await app.open(1280, "/?q=%23tab&layout=table");
    const row = (title: string) => page.getByRole("row").filter({ hasText: title });
    await eventually(async () => expect(await row("Lunch").textContent()).toContain("20"));
    await eventually(async () => expect(await row("Taxi").textContent()).toContain("40"));
    await eventually(async () => expect(await page.getByText("Sum doubled").count()).toBe(1));
    expect(await page.getByRole("form", { name: "Values of this note" }).count()).toBe(0);
  }, 30_000);

  test("two pad-inputs in one row are edited in Read and rewrite the note", async () => {
    await app.api.create({ title: "Snack", body: "x", tags: ["snack", "amount:usd10"] });
    const body = [
      "Budget",
      "",
      "```pad-row",
      "[[items]]",
      'type = "pad-input"',
      'name = "usd_brl"',
      'label = "Rate"',
      'kind = "number"',
      'value = "5"',
      "",
      "[[items]]",
      'type = "pad-input"',
      'name = "markup"',
      'label = "Markup"',
      'kind = "number"',
      'value = "1"',
      "```",
      "",
      "```pad-view v2",
      'query = "#snack"',
      'layout = "table"',
      'properties = ["amount", "converted"]',
      'formulas = ["converted = number(amount) * usd_brl * markup"]',
      "[[highlight]]",
      'when = "= converted > 100"',
      'on = "converted"',
      'tone = "danger"',
      'label = "Too much"',
      "```",
    ].join("\n");
    const note = await app.api.create({ title: "Budget note", body });
    const page = await app.open(1280);
    await openNote(page, "Budget note");
    const row = page.getByRole("row").filter({ hasText: "Snack" });
    await eventually(async () => expect(await row.textContent()).toContain("50"));
    expect(await row.textContent()).not.toContain("Too much");

    // Each field is an edit of the note's text, and both sit on one line.
    const [rate, markup] = [
      page.getByRole("textbox", { name: "Rate" }),
      page.getByRole("textbox", { name: "Markup" }),
    ];
    const [a, b] = [await rate.boundingBox(), await markup.boundingBox()];
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(4);
    await page.getByRole("textbox", { name: "Rate" }).fill("12");
    await page.getByRole("textbox", { name: "Rate" }).press("Enter");
    await eventually(async () => expect(await row.textContent()).toContain("120"));
    await eventually(async () => expect(await row.textContent()).toContain("Too much"));
    await page.getByRole("textbox", { name: "Markup" }).fill("2");
    await page.getByRole("textbox", { name: "Markup" }).press("Enter");
    await eventually(async () => expect(await row.textContent()).toContain("240"));
    await page.getByRole("button", { name: "Markup negative" }).click();
    await eventually(async () => expect(await row.textContent()).toContain("-240"));
    await eventually(async () => {
      const saved = (await app.api.get(note.id)).body;
      expect(saved).toContain('value = "12"');
      expect(saved).toContain('name = "markup"\nlabel = "Markup"\nkind = "number"\nvalue = "-2"');
      expect(saved).toContain('when = "= converted > 100"');
    });
  }, 40_000);
});
