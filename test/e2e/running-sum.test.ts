// A ledger with a running balance in a real browser: the card, the column and the stacked table.
import { expect, test } from "bun:test";

import { describeE2E, eventually, openNote, useApp } from "@test/e2e/support";

describeE2E("running balance", () => {
  const app = useApp();

  const seed = async () => {
    for (const [title, date, amount] of [
      ["Salary", "2026-09-05", "brl4200.00"],
      ["Rent", "2026-09-08", "brl-2100.00"],
      ["Flight home", "2026-10-15", "brl-1380.00"],
    ] as const)
      await app.api.create({
        title,
        body: title,
        tags: ["ledger", `date:${date}`, `amount:${amount}`],
      });
    await app.api.create({
      title: "Account",
      body: [
        "```pad-total",
        'query = "#ledger"',
        'total = "Balance = running_sum(amount, brl 5000)"',
        "```",
        "",
        "```pad-view v2",
        'query = "#ledger"',
        'layout = "table"',
        'sort = "date desc"',
        'formulas = ["balance = running_sum(amount, brl 5000)"]',
        'properties = ["date", "amount", "balance"]',
        "table_columns = []",
        'table_narrow = "stacked"',
        "```",
      ].join("\n"),
    });
  };

  test("the card shows the current balance and each row its own, stacked on a phone when asked", async () => {
    await seed();
    const page = await app.open(1280);
    await openNote(page, "Account");
    const row = (title: string) => page.getByRole("row").filter({ hasText: title });
    await eventually(async () =>
      expect(await row("Flight home").innerText()).toContain("5,720.00"),
    );
    expect(await row("Salary").innerText()).toContain("9,200.00");
    expect(await page.getByText("Balance", { exact: true }).count()).toBeGreaterThan(0);

    await page.setViewportSize({ width: 320, height: 640 });
    const cell = (column: string) => row("Flight home").locator(`td[data-column="${column}"]`);
    await eventually(async () => {
      const title = (await cell("title").boundingBox())!;
      const balance = (await cell("property:balance").boundingBox())!;
      // The balance is on screen without scrolling sideways, under the amount.
      expect(balance.x + balance.width).toBeLessThanOrEqual(320);
      expect(balance.x).toBeGreaterThan(title.x);
      expect(balance.y).toBeGreaterThan((await cell("property:amount").boundingBox())!.y);
    });
  });

  test("no header or sort choice leaves a running balance without its order", async () => {
    await seed();
    // A search of its own: a view is picked up by its search, and the next test has `#ledger`.
    const query = "#ledger date>=2000-01-01";
    await app.api.saveView({
      name: "Balances",
      query,
      layout: "table",
      options: {
        sort: { by: "date", desc: true },
        formulas: ["balance = running_sum(amount)"],
        properties: ["date", "balance"],
      },
    });
    const page = await app.open(1280, `/notes?q=${encodeURIComponent(query)}`);
    const header = page.getByRole("columnheader", { name: "date", exact: true });
    await eventually(async () => expect(await header.getAttribute("aria-sort")).toBe("descending"));
    // The press after descending would take the sort away: it turns the order round instead.
    await header.getByRole("button").click();
    await eventually(async () => expect(await header.getAttribute("aria-sort")).toBe("ascending"));
    expect(
      await page
        .getByRole("columnheader", { name: "balance", exact: true })
        .getByRole("button")
        .count(),
    ).toBe(0);

    await page.getByRole("button", { name: /^Sort:/ }).click();
    const choices = page.getByRole("radiogroup", { name: "Sort by" });
    await eventually(async () =>
      expect(await choices.getByRole("radio").count()).toBeGreaterThan(0),
    );
    expect(await choices.getByRole("radio", { name: "balance" }).count()).toBe(0);
    expect(await choices.getByRole("radio", { name: "Latest updated" }).count()).toBe(0);
  });

  test("a phone shows the list for a table, until the view asks for another way", async () => {
    await seed();
    const view = await app.api.saveView({ name: "Ledger", query: "#ledger", layout: "table" });
    const page = await app.open(390, "/notes?q=%23ledger");
    await page.goto(new URL(`/notes?view=${view.id}`, page.url()).href);
    const notes = page.getByRole("navigation", { name: "Notes" });
    await eventually(async () => expect(await notes.getAttribute("data-layout")).toBe("list"));

    await page.getByRole("button", { name: "Properties", exact: true }).click();
    await page
      .getByRole("radiogroup", { name: "On a phone" })
      .getByRole("radio", { name: "Stack" })
      .click();
    await eventually(async () => expect(await notes.getAttribute("data-layout")).toBe("table"));
  });

  test("a long value in a stacked row is cut at its end, not at both", async () => {
    await app.api.create({
      title: "Invoice",
      body: "x",
      tags: ["bills", "kind-of:a-very-long-category-name-without-any-spaces-at-all", "size:9"],
    });
    const view = await app.api.saveView({
      name: "Bills",
      query: "#bills",
      layout: "table",
      options: { properties: ["kind-of", "size"], tableNarrow: "stacked" },
    });
    const page = await app.open(320, "/notes?q=%23bills");
    await page.goto(new URL(`/notes?view=${view.id}`, page.url()).href);
    const cell = page.locator('td[data-column="property:kind-of"]');
    await eventually(async () => {
      const found = await cell.evaluate((td) => {
        const text = document.createTreeWalker(td.lastElementChild!, NodeFilter.SHOW_TEXT);
        const first = document.createRange();
        first.setStart(text.nextNode()!, 0);
        first.setEnd(first.startContainer, 1);
        const pill = td.lastElementChild!.getBoundingClientRect();
        return {
          starts: first.getBoundingClientRect().left - pill.left,
          over: pill.right - td.getBoundingClientRect().right,
        };
      });
      expect(found.starts).toBeGreaterThanOrEqual(0);
      expect(found.over).toBeLessThanOrEqual(0.5);
    });
  });
});
