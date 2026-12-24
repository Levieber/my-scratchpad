// `pad-total` cards and `pad-progress` goals in a real browser: the figures the server computes,
// money with its currency, grouping, a goal past its target or in two currencies, every screen
// size, and a shared page that counts shared notes only and never shows the owner's search.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, test, useApp, violations } from "@test/e2e/support";

import type { ShareResult, SharedNote } from "@/shared/domain/domain";

describeE2E("totals and goals", () => {
  const app = useApp();

  const share = async (id: string) =>
    (
      (await (
        await fetch(new URL(`/api/notes/${id}/share`, app.server.url), { method: "POST" })
      ).json()) as ShareResult
    ).share;

  const seedSavings = async () => {
    await app.api.create({ title: "Deposit May", body: "a", tags: ["savings", "amount:brl2000"] });
    await app.api.create({ title: "Deposit June", body: "b", tags: ["savings", "amount:brl1250"] });
    await app.api.create({ title: "Budget", body: "c", tags: ["budget", "limit:brl4000"] });
  };

  test("a pad-total shows its figure with the currency, and one for each group", async () => {
    await app.api.create({
      title: "Rent",
      body: "a",
      tags: ["bill", "category:home", "amount:brl-900"],
    });
    await app.api.create({
      title: "Lunch",
      body: "b",
      tags: ["bill", "category:food", "amount:brl-40.50"],
    });
    await app.api.create({
      title: "Bills",
      body: [
        "# Bills",
        "",
        "```pad-total",
        'label = "Spent"',
        'query = "#bill"',
        'total = "Spent = abs(sum(amount))"',
        'group = "category:"',
        "```",
      ].join("\n"),
    });
    for (const width of [320, 1280]) {
      const page = await app.open(width);
      await openNote(page, "Bills");
      const card = page.locator('[data-slot="pad-total"]');
      await card.waitFor();
      await eventually(async () => {
        const text = (await card.textContent()) ?? "";
        expect(text).toContain("940.50");
        expect(text).toContain("900.00");
        expect(text).toContain("40.50");
        expect(text).toContain("home");
        expect(text).toContain("food");
      });
      expect(await violations(page)).toEqual([]);
    }
  }, 30_000);

  test("names the notes in no group by what they lack, a category or a date", async () => {
    const loose = await app.api.create({
      title: "Loose",
      body: "a",
      tags: ["loose", "amount:brl5"],
    });
    const card = (group: string, label: string) =>
      [
        "```pad-total",
        `label = "${label}"`,
        'query = "#loose"',
        'total = "Spent = sum(amount)"',
        `group = "${group}"`,
        "```",
      ].join("\n");
    const hub = await app.api.create({
      title: "Loose ends",
      body: [card("category:", "By category"), "", card("month:date", "By month")].join("\n"),
    });
    const { path } = await share(hub.id);
    const page = await app.open(1280);
    await openNote(page, "Loose ends");
    const read = async () => {
      const byCategory = page.getByRole("region", { name: /By category/ });
      const byMonth = page.getByRole("region", { name: /By month/ });
      await eventually(async () => {
        expect(await byCategory.textContent()).toContain("No group");
        expect(await byMonth.textContent()).toContain("No date");
      });
      expect(await byCategory.textContent()).not.toContain("No date");
    };
    await read();
    // A visitor's card is told the grouping too.
    await app.api.share(loose.id);
    await page.goto(new URL(path, app.server.url).href);
    await read();
  }, 30_000);

  test("a pad-total on a shared page counts shared notes only and hides the search", async () => {
    const open = await app.api.create({
      title: "Public",
      body: "a",
      tags: ["tab", "amount:brl10"],
    });
    await app.api.create({ title: "Private", body: "b", tags: ["tab", "amount:brl500"] });
    const hub = await app.api.create({
      title: "Hub",
      body: [
        "```pad-total",
        'label = "Tab"',
        'query = "#tab"',
        'total = "Sum = sum(amount)"',
        "```",
      ].join("\n"),
    });
    await share(open.id);
    const link = await share(hub.id);
    const page = await app.open(1280);
    await page.goto(new URL(link.path, app.server.url).href);
    const card = page.locator('[data-slot="pad-total"]');
    await card.waitFor();
    await eventually(async () => expect(await card.textContent()).toContain("10.00"));
    expect(await card.textContent()).not.toContain("510");
    expect(await page.getByText("#tab").count()).toBe(0);
    expect(await violations(page)).toEqual([]);
  }, 30_000);

  test("a shared card with no figures shows a dash, not that it is loading", async () => {
    const hub = await app.api.create({
      title: "Uncomputed",
      body: ["```pad-total", 'query = "#tab"', 'total = "Sum = sum(amount)"', "```"].join("\n"),
    });
    const link = await share(hub.id);
    const context = await app.context(1280);
    await context.route(/\/api\/shared\//, async (route) => {
      const response = await route.fetch();
      const note = (await response.json()) as SharedNote;
      const totals = note.totals?.map((x) => ({ ...x, answer: null }));
      await route.fulfill({ response, json: { ...note, totals } });
    });
    const page = await context.newPage();
    await page.goto(new URL(link.path, app.server.url).href);
    const card = page.locator('[data-slot="pad-total"]');
    await card.getByText("—").waitFor();
    expect(await card.getByRole("status").count()).toBe(0);
  });

  test("a pad-progress shows both values and the percentage on a bar, at every size", async () => {
    await seedSavings();
    await app.api.create({
      title: "Goals",
      body: [
        "# Goals",
        "",
        "```pad-progress",
        'label = "Emergency fund"',
        'query = "#savings"',
        'current = "Saved = sum(amount)"',
        'target = "brl 5000"',
        "```",
        "",
        "```pad-progress",
        'label = "Within budget"',
        'query = "#savings"',
        'current = "Saved = sum(amount)"',
        'target = "total(\\"#budget\\", sum(limit))"',
        "```",
        "",
        "```pad-progress",
        'label = "Deposits"',
        'query = "#savings"',
        'current = "Made = count()"',
        'target = "12"',
        'unit = "deposits this year"',
        "```",
      ].join("\n"),
    });
    for (const width of [320, 390, 1280, 2560]) {
      const page = await app.open(width);
      await openNote(page, "Goals");
      const goal = page.getByRole("region", { name: "Goal: Emergency fund" });
      await goal.waitFor();
      await eventually(async () => {
        const text = (await goal.textContent()) ?? "";
        expect(text).toContain("3,250.00");
        expect(text).toContain("5,000.00");
        expect(text).toContain("65%");
      });
      const bar = goal.getByRole("progressbar", { name: "Emergency fund" });
      expect(await bar.evaluate((el: HTMLProgressElement) => el.value)).toBe(65);
      // The target can be a formula over another search.
      const budget = page.getByRole("region", { name: "Goal: Within budget" });
      await eventually(async () => expect(await budget.textContent()).toContain("81.3%"));
      // The unit follows the target as written, and a screen reader hears it.
      const deposits = page.getByRole("region", { name: "Goal: Deposits" });
      await eventually(async () =>
        expect(await deposits.textContent()).toContain("2 / 12 deposits this year"),
      );
      expect(await deposits.getByRole("progressbar").getAttribute("aria-valuetext")).toBe(
        "2 of 12 deposits this year, 16.7%",
      );
      expect(await violations(page)).toEqual([]);
    }
  }, 60_000);

  test("a goal past its target keeps the percentage and fills the bar; two currencies say why", async () => {
    await app.api.create({ title: "Prize", body: "a", tags: ["prize", "amount:brl3250"] });
    await app.api.create({
      title: "Over",
      body: [
        "```pad-progress",
        'label = "Beaten"',
        'query = "#prize"',
        'current = "Saved = sum(amount)"',
        'target = "brl 1000"',
        "```",
        "",
        "```pad-progress",
        'label = "Not started"',
        'query = "#nothing-yet"',
        'current = "Saved = sum(amount)"',
        'target = "brl 1000"',
        "```",
        "",
        "```pad-progress",
        'label = "No currency"',
        'query = "#prize"',
        'current = "Saved = sum(amount)"',
        'target = "5000"',
        "```",
        "",
        "```pad-progress",
        'label = "Mixed"',
        'query = "#prize"',
        'current = "Saved = sum(amount)"',
        'target = "usd 1000"',
        "```",
      ].join("\n"),
    });
    const page = await app.open(1280);
    await openNote(page, "Over");
    const beaten = page.getByRole("region", { name: "Goal: Beaten" });
    await eventually(async () => expect(await beaten.textContent()).toContain("325%"));
    expect(
      await beaten.getByRole("progressbar").evaluate((el: HTMLProgressElement) => el.value),
    ).toBe(100);
    // Before the first deposit the goal reads 0%, not an error.
    const empty = page.getByRole("region", { name: "Goal: Not started" });
    await eventually(async () => expect(await empty.textContent()).toContain("0%"));
    expect(await empty.getByRole("alert").count()).toBe(0);
    // A target without the currency can't be compared with money, and says so.
    await page.getByRole("region", { name: "Goal: No currency" }).getByRole("alert").waitFor();
    const mixed = page.getByRole("region", { name: "Goal: Mixed" });
    await mixed.getByRole("alert").waitFor();
    // Each card says why itself: a toast would only repeat it, at every poll.
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
    expect(await violations(page)).toEqual([]);
  }, 30_000);

  test("a pad-progress on a shared page counts shared notes only and hides the search", async () => {
    const deposit = await app.api.create({
      title: "Shared deposit",
      body: "a",
      tags: ["pot", "amount:brl300"],
    });
    await app.api.create({ title: "Hidden deposit", body: "b", tags: ["pot", "amount:brl9000"] });
    const hub = await app.api.create({
      title: "Pot",
      body: [
        "```pad-progress",
        'label = "Pot"',
        'query = "#pot"',
        'current = "Saved = sum(amount)"',
        'target = "brl 600"',
        'unit = "saved"',
        "```",
      ].join("\n"),
    });
    await share(deposit.id);
    const link = await share(hub.id);
    const page = await app.open(390);
    await page.goto(new URL(link.path, app.server.url).href);
    const goal = page.getByRole("region", { name: "Goal: Pot" });
    await goal.waitFor();
    await eventually(async () => {
      const text = (await goal.textContent()) ?? "";
      expect(text).toContain("300.00");
      expect(text).toContain("600.00 saved");
      expect(text).toContain("50%");
    });
    expect(await goal.textContent()).not.toContain("9,000");
    expect(await page.getByText("#pot").count()).toBe(0);
    expect(await violations(page)).toEqual([]);
  }, 30_000);
});
