// The documentation in the app: found by its words, opened on the app's controls, with writing by
// hand one tab away, and an address for each page.
import { expect } from "bun:test";

import { describeE2E, eventually, rail, test, useApp, violations } from "@test/e2e/support";

import { COMPONENT_DOCS } from "@/modules/blocks/domain/components";

describeE2E("documentation", () => {
  const app = useApp();

  test("the rail opens the index, a search finds a page, and the page opens on the app's controls", async () => {
    const page = await app.open(1280, "/");
    await rail(page).getByRole("link", { name: "Docs" }).click();
    await page.getByRole("heading", { name: "Docs", level: 1 }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/docs");
    await page.getByRole("heading", { name: "Guides" }).waitFor();
    // The API's description is a file: it opens beside the app, which has no frame for it.
    const api = page.locator("main").getByRole("link", { name: "API reference" });
    expect([await api.getAttribute("href"), await api.getAttribute("target")]).toEqual([
      "/openapi.json",
      "_blank",
    ]);

    await page.getByRole("searchbox", { name: "Search the documentation" }).fill("ledger zebra");
    await page.getByText("No page has these words.").waitFor();
    await page.getByRole("searchbox", { name: "Search the documentation" }).fill("budgets");
    await page.locator("main").getByRole("link", { name: "Finances" }).click();
    await page.getByRole("heading", { name: "Finances", level: 1 }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/docs/finances");

    const tab = (name: string) => page.getByRole("tab", { name, exact: true });
    expect(await tab("In the app").getAttribute("aria-selected")).toBe("true");
    expect(await page.getByRole("heading", { name: "Budgets" }).count()).toBe(0);
    await tab("By hand").click();
    await page.getByRole("heading", { name: "Budgets" }).waitFor();

    await page.goBack();
    await page.getByRole("heading", { name: "Docs", level: 1 }).waitFor();
  });

  test("a page's address opens it, one without a control says so, and a wrong name is told", async () => {
    const page = await app.open(1280, "/docs/pad-stat");
    await page.getByText("There is no control for this in the app yet").waitFor();
    await page.getByRole("heading", { name: "Fields" }).waitFor();
    expect(await page.getByRole("tab").count()).toBe(0);
    await page
      .getByRole("navigation", { name: "Pages" })
      .getByRole("link", { name: "Formulas and totals" })
      .click();
    await page.getByRole("heading", { name: "Formulas and totals", level: 1 }).waitFor();
    await page.goto("/docs/nothing-here");
    await page.getByText("There is no documentation page here.").waitFor();
  });

  test("a browser in Portuguese reads the pages in Portuguese", async () => {
    const context = await app.context(1280, "pt-BR");
    const page = await context.newPage();
    await page.goto("/docs/finances");
    await page.getByRole("heading", { name: "Finanças", level: 1 }).waitFor();
    await page.getByRole("tab", { name: "À mão" }).waitFor();
  });

  test("a component's example is copied as written, and drawn beside it from its sample notes", async () => {
    const context = await app.context();
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    for (const { name, examples } of COMPONENT_DOCS) {
      await page.goto(`/docs/${name}`);
      await page.getByRole("tab").or(page.getByText("There is no control")).first().waitFor();
      const hand = page.getByRole("tab", { name: "By hand" });
      if (await hand.count()) await hand.click();
      const previews = page.locator("[data-slot=pad-docs-preview]");
      await eventually(async () => expect(await previews.count()).toBe(examples.length));
      for (const preview of await previews.all()) {
        await eventually(async () => expect((await preview.innerText()).trim()).not.toBe(""));
        // A block that failed to draw is left as its source.
        expect([name, await preview.locator("pre").count()]).toEqual([name, 0]);
      }
    }
    await page.goto("/docs/pad-stat");
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    await page.getByText("Example copied").waitFor();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      COMPONENT_DOCS.find((d) => d.name === "pad-stat")!.examples[0]!.block,
    );
  });

  test("the playground shows what is typed, says what is wrong, and leaves the notes alone", async () => {
    await app.api.create({ title: "Real rent", tags: ["spent", "amount:brl900"] });
    const page = await app.open(1280, "/docs");
    await page.locator("main").getByRole("link", { name: "Playground" }).click();
    await page.getByRole("heading", { name: "Playground", level: 1 }).waitFor();
    const shown = page.locator("[data-slot=pad-playground-shown]");
    // It opens on an example that works.
    await shown.getByText("R$165.50").waitFor();

    const sample = (n: number) => page.getByRole("group", { name: `Note ${n}`, exact: true });
    const title = (n: number) => sample(n).getByRole("textbox", { name: "Title" });
    const tags = (n: number) => sample(n).getByRole("textbox", { name: "Tags" });
    await title(1).fill("Tea");
    await tags(1).fill("#spent #amount:brl3");
    await title(2).fill("Bus");
    await tags(2).fill("#spent #amount:brl4");
    const text = page.getByRole("textbox", { name: "Text" });
    const total = (formula: string) =>
      ["```pad-total", 'query = "#spent"', `total = "Spent = ${formula}"`, "```"].join("\n");
    await text.fill(total("sum(amount)"));
    await shown.getByText("R$7.00").waitFor();
    await page.getByRole("searchbox", { name: "Search" }).fill("#amount>brl3");
    const found = page.getByRole("region", { name: "Notes the search finds" });
    await found.getByText("Bus").waitFor();
    expect(await found.getByRole("listitem").count()).toBe(1);

    await text.fill(total("sun(amount)"));
    await page.getByRole("region", { name: "Problems in the text" }).getByText("line 3").waitFor();
    await title(1).fill("");
    await sample(1).getByText("A note with tags needs a title.").waitFor();
    await title(1).fill("Tea");

    // Adding goes on to the new note's title, and removing leaves the keyboard a place to be.
    await text.fill(total("sum(amount)"));
    const add = page.getByRole("button", { name: "Add a note" });
    await add.press("Enter");
    await page.keyboard.type("Lunch");
    await tags(3).fill("spent amount:brl10");
    await shown.getByText("R$17.00").waitFor();
    await page.getByRole("button", { name: "Remove note 1" }).press("Enter");
    await shown.getByText("R$14.00").waitFor();
    expect(await title(1).inputValue()).toBe("Bus");
    expect(await add.evaluate((el) => el === document.activeElement)).toBe(true);

    await text.fill(
      ["```pad-form", "[[field]]", 'name = "what"', 'type = "text"', "```"].join("\n"),
    );
    await shown.getByRole("textbox", { includeHidden: true }).waitFor();
    const notes = await page.evaluate(async () => (await fetch("/api/notes")).json());
    expect(notes).toHaveLength(1);
  });

  test("an example opens in the playground with its sample notes, on the day they are for", async () => {
    const page = await app.open(1280, "/docs/pad-chart");
    await page.getByRole("button", { name: "Try it" }).first().click();
    await page.getByRole("heading", { name: "Playground", level: 1 }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/docs/playground");
    const first = page.getByRole("group", { name: "Note 1", exact: true });
    expect(await first.getByRole("textbox", { name: "Title" }).inputValue()).toBe("Groceries");
    expect(await first.getByRole("textbox", { name: "Tags" }).inputValue()).toStartWith("#spent");
    await page
      .locator("[data-slot=pad-playground-shown]")
      .getByRole("rowheader", { name: "transport" })
      .waitFor();
    await page.goBack();
    await page.getByRole("heading", { name: "Fields" }).waitFor();
  });

  test("a run that doesn't get through says so in place of the result", async () => {
    const page = await app.open(1280, "/docs");
    await page.route("**/api/playground*", (route) => route.abort());
    await page.locator("main").getByRole("link", { name: "Playground" }).click();
    await page.locator("main").getByRole("alert").waitFor();
    expect(await page.locator("[data-slot=pad-playground-shown]").count()).toBe(0);
  });

  const TABLE = "[data-slot=pad-docs-preview]:has([data-slot=pad-table])";
  const hiddenIn = (el: Element) => el.scrollWidth - el.clientWidth;

  for (const width of [1280, 1920])
    test(`at ${width} px an example's table is seen whole`, async () => {
      const page = await app.open(width, "/docs/pad-view");
      await page.getByRole("tab", { name: "By hand" }).click();
      const table = page.locator(TABLE);
      await table.waitFor();
      expect(await table.evaluate(hiddenIn)).toBe(0);
    });

  test("where a table is wider than the page, it scrolls to its last column", async () => {
    const page = await app.open(760, "/docs/pad-view");
    // The list of pages leaves its room to the text.
    expect(await page.getByRole("navigation", { name: "Pages", exact: true }).count()).toBe(0);
    await page.getByRole("tab", { name: "By hand" }).click();
    const table = page.locator(TABLE);
    await table.waitFor();
    expect(await table.evaluate(hiddenIn)).toBeGreaterThan(0);
    await table.scrollIntoViewIfNeeded();
    await table.hover();
    await page.mouse.wheel(2000, 0);
    await eventually(async () =>
      expect(
        await table.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft),
      ).toBeLessThan(2),
    );
    expect(await violations(page)).toEqual([]);
  });

  for (const width of [320, 1280])
    test(`at ${width} px the playground fits and passes the accessibility checks`, async () => {
      const page = await app.open(width, "/docs/playground");
      await page.locator("[data-slot=pad-playground-shown]").getByText("R$165.50").waitFor();
      expect(await violations(page)).toEqual([]);
    });

  for (const width of [320, 1280])
    test(`at ${width} px the index and a page fit, and pass the accessibility checks`, async () => {
      const page = await app.open(width, "/docs");
      await page.getByRole("heading", { name: "Guides" }).waitFor();
      expect(await violations(page)).toEqual([]);
      for (const name of ["finances", "formulas", "pad-view", "search"]) {
        await page.goto(`/docs/${name}`);
        await page
          .getByRole("tabpanel")
          .or(page.getByText("There is no control"))
          .first()
          .waitFor();
        const hand = page.getByRole("tab", { name: "By hand" });
        if (await hand.count()) await hand.click();
        const over = await page.evaluate(() => {
          const body = document.querySelector("[data-slot=pad-page-body]") ?? document.body;
          return [document.body.scrollWidth - innerWidth, body.scrollWidth - body.clientWidth];
        });
        expect([name, ...over.map((n) => n <= 0)]).toEqual([name, true, true]);
        expect(await violations(page)).toEqual([]);
      }
    });
});
