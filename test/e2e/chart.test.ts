// `pad-chart` in a real browser: bars over a total's groups and a line over a property's history,
// one chart for each currency, the table behind it, phones, the dark theme and the shared page.
import { expect, test } from "bun:test";

import { describeE2E, eventually, openNote, useApp, violations } from "@test/e2e/support";

const block = (...lines: string[]) => ["```pad-chart", ...lines, "```"].join("\n");

describeE2E("pad-chart", () => {
  const app = useApp();

  /** Spending in two currencies over three categories, a rent raised once, and a page of both. */
  async function finances(name: string) {
    const tag = `${name.toLowerCase()}-spent`;
    for (const [category, amount] of [
      ["rent", "brl2400"],
      ["food", "brl780.50"],
      ["transport", "brl320"],
      ["travel", "usd45"],
    ])
      await app.api.create({
        title: `${name} ${category}`,
        tags: [tag, `category:${category}`, `amount:${amount}`],
      });
    const flat = await app.api.create({ title: `${name} flat`, tags: ["rent:brl2100"] });
    await app.api.update(flat.id, { tags: ["rent:brl2250"] }, "claude-code");
    const hub = await app.api.create({
      title: `${name} overview`,
      body: [
        `# ${name} overview`,
        "",
        block(
          `query = "#${tag}"`,
          'total = "Spent = sum(amount)"',
          'group = "category:"',
          'label = "Spending"',
        ),
        "",
        block('property = "rent"', `from = "${name} flat"`, 'label = "Rent"'),
      ].join("\n"),
    });
    return { flat, hub };
  }

  test("a chart for each currency, and the figures as a table", async () => {
    await finances("Home");
    const page = await app.open(1280);
    await openNote(page, "Home overview");

    const spending = page.getByRole("region", { name: "Chart: Spending", exact: true });
    // Named by its currency, so two charts are never read as one scale.
    await eventually(async () =>
      expect(await spending.locator('[data-slot="pad-plot"]').count()).toBe(2),
    );
    // A category with nothing in a currency takes no room in its chart.
    const dollars = spending.locator('section[aria-label="Spending, USD"]');
    expect(await dollars.textContent()).toContain("travel");
    expect(await dollars.textContent()).not.toContain("food");
    const table = spending.getByRole("table");
    expect(await table.locator("tbody tr").count()).toBe(4);
    expect(await table.textContent()).toContain("2,400.00");
    expect(await table.textContent()).not.toContain("No date");
    await spending.getByRole("button", { name: "Table" }).click();
    await eventually(async () =>
      expect(await spending.locator('[data-slot="pad-plot"]').count()).toBe(0),
    );
    expect(await table.isVisible()).toBe(true);

    const rent = page.getByRole("region", { name: "Chart: Rent", exact: true });
    await eventually(async () => expect(await rent.locator("polyline").count()).toBe(1));
    expect(await rent.getByRole("table").textContent()).toContain("2,250.00");
    expect(await violations(page)).toEqual([]);
  }, 30_000);

  test("fits a phone, light and dark, scrolling inside the card", async () => {
    await finances("Phone");
    for (const [width, scheme] of [
      [320, "dark"],
      [390, "light"],
    ] as const) {
      const page = await app.open(width);
      await page.emulateMedia({ colorScheme: scheme });
      await openNote(page, "Phone overview");
      const spending = page.getByRole("region", { name: "Chart: Spending", exact: true });
      await eventually(async () =>
        expect(await spending.locator('[data-slot="pad-plot"]').count()).toBe(2),
      );
      const edge = (await spending.boundingBox())!;
      expect(edge.x + edge.width).toBeLessThanOrEqual(width);
      for (const plot of await spending.locator('[data-slot="pad-plot"]').all()) {
        const box = (await plot.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(edge.x + edge.width);
      }
      expect(await violations(page)).toEqual([]);
    }
  }, 30_000);

  test("a shared page charts shared notes only", async () => {
    const { flat, hub } = await finances("Cabin");
    await app.api.share(flat.id);
    const { share } = (await app.api.share(hub.id)) as { share: { path: string } };

    const page = await app.open(1280);
    await page.goto(new URL(share.path, app.server.url).href);
    const rent = page.getByRole("region", { name: "Chart: Rent", exact: true });
    await eventually(async () => expect(await rent.locator("tbody tr").count()).toBe(2));
    const spending = page.getByRole("region", { name: "Chart: Spending", exact: true });
    expect(await spending.textContent()).toContain("Nothing to chart");
    expect(await violations(page)).toEqual([]);
  }, 30_000);
});
