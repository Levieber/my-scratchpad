// The documentation in the app: found by its words, opened on the app's controls, with writing by
// hand one tab away, and an address for each page.
import { expect } from "bun:test";

import { describeE2E, eventually, rail, test, useApp, violations } from "@test/e2e/support";

import { COMPONENT_DOCS } from "@/shared/components";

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
