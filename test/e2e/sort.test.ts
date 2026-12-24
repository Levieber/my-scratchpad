// Sorting by a column or a property (views/domain/sorting.ts) in a real browser: the toolbar's Sort
// control in every layout, kept in the address for a search and in the view for a saved one, and
// the table's headers showing the same sort.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, saveView, test, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { View } from "@/shared/domain/domain";

const pick = (page: Page, label: string) =>
  page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: label }).click();

const choose = async (page: Page, label: string) => {
  const sort = page.getByRole("button", { name: /^Sort/ });
  if ((await page.getByRole("dialog", { name: "Sort order" }).count()) === 0) await sort.click();
  await page
    .getByRole("dialog", { name: "Sort order" })
    .getByRole("radio", { name: label, exact: true })
    .click();
};

describeE2E("sort", () => {
  const app = useApp();
  const views = async () =>
    (await (await fetch(new URL("/api/views", app.server.url))).json()) as View[];

  const seed = async (tag: string) => [
    await app.api.create({ title: "mid", body: "x", tags: [tag, "due:2026-06-01", "amount:-20"] }),
    await app.api.create({ title: "early", body: "x", tags: [tag, "due:2026-01-01", "amount:5"] }),
    await app.api.create({
      title: "late",
      body: "x",
      tags: [tag, "due:2026-12-01", "amount:-100"],
    }),
  ];

  test("a search sorted by a property keeps it in the address, in the list's order", async () => {
    await seed("sortp");
    const page = await app.open(1280, "/?q=%23sortp&layout=list");
    await choose(page, "Due");
    await eventually(() => expect(new URL(page.url()).searchParams.get("sort")).toBe("due"));
    const order = () =>
      page
        .locator("nav[aria-label=Notes] li")
        .evaluateAll((li) => li.map((n) => /early|mid|late/.exec(n.textContent ?? "")?.[0]));
    await eventually(async () => expect(await order()).toEqual(["early", "mid", "late"]));

    await page
      .getByRole("dialog", { name: "Sort order" })
      .getByRole("radio", { name: "Descending" })
      .click();
    await eventually(async () => expect(await order()).toEqual(["late", "mid", "early"]));

    // The address alone brings it back.
    const other = await app.open(1280, page.url().replace(/^https?:\/\/[^/]+/, ""));
    await eventually(async () =>
      expect(
        await other
          .locator("nav[aria-label=Notes] li")
          .evaluateAll((li) => li.map((n) => /early|mid|late/.exec(n.textContent ?? "")?.[0])),
      ).toEqual(["late", "mid", "early"]),
    );
  }, 30_000);

  test("by magnitude, and a table's header shows and changes the same sort", async () => {
    await seed("sortm");
    const page = await app.open(1280, "/?q=%23sortm&layout=table");
    await page.getByRole("table").waitFor();
    await choose(page, "Amount");
    await page.getByRole("switch", { name: "By magnitude, sign aside" }).click();
    await eventually(() =>
      expect(new URL(page.url()).searchParams.get("sort")).toBe("abs(amount)"),
    );
    const first = () => page.getByRole("table").getByRole("row").nth(1).textContent();
    await eventually(async () => expect(await first()).toContain("early"));

    await page.getByRole("button", { name: /^Sort/ }).press("Escape");
    // A property's column, once shown, is the header of that sort.
    await page.getByRole("columnheader", { name: "Updated" }).getByRole("button").click();
    await eventually(() => expect(new URL(page.url()).searchParams.get("sort")).toBe("-updated"));
    await eventually(async () =>
      expect(
        await page.getByRole("columnheader", { name: "Updated" }).getAttribute("aria-sort"),
      ).toBe("descending"),
    );
  }, 30_000);

  test("a saved view keeps its sort, which orders another layout too", async () => {
    await seed("sortv");
    const page = await app.open(1280, "/?q=%23sortv&layout=grid");
    await choose(page, "Due");
    await saveView(page, "By due");
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "By due")?.options).toMatchObject({
        sort: { by: "due", desc: false },
      }),
    );

    await pick(page, "Board");
    await page.getByRole("button", { name: /^Sort/ }).waitFor();
    await choose(page, "Latest updated");
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "By due")?.options).not.toHaveProperty("sort"),
    );
  }, 30_000);

  test("an embedded view and a shared page have the control too, ordering their own notes", async () => {
    const notes = await seed("sorte");
    // A visitor is only sent the properties the view shows, so only those can be sorted by.
    const block = '```pad-view v2\nquery = "#sorte"\nlayout = "list"\nproperties = ["due"]\n```';
    const note = await app.api.create({ title: "Sort home", body: `# Sort home\n\n${block}` });
    const page = await app.open(1280);
    await openNote(page, "Sort home");
    const embedded = page.getByRole("region", { name: "Embedded view: #sorte" });
    const order = (where: Page | ReturnType<Page["locator"]>) =>
      where
        .getByRole("listitem")
        .evaluateAll((li) => li.map((n) => /early|mid|late/.exec(n.textContent ?? "")?.[0]));
    await embedded.getByRole("button", { name: /^Sort/ }).click();
    await page
      .getByRole("dialog", { name: "Sort order" })
      .getByRole("radio", { name: "Due" })
      .click();
    await eventually(async () => expect(await order(embedded)).toEqual(["early", "mid", "late"]));
    // The main list's own order is untouched.
    expect(new URL(page.url()).searchParams.get("sort")).toBeNull();

    for (const n of notes) await app.api.share(n.id);
    const { share: s } = await app.api.share(note.id);
    const visitor = await (await app.context(1280)).newPage();
    await visitor.goto(s.path);
    const shown = visitor.getByRole("region", { name: "Embedded view" });
    await shown.getByRole("button", { name: /^Sort/ }).click();
    await visitor
      .getByRole("dialog", { name: "Sort order" })
      .getByRole("radio", { name: "Due" })
      .click();
    await visitor
      .getByRole("dialog", { name: "Sort order" })
      .getByRole("radio", { name: "Descending" })
      .click();
    await eventually(async () => expect(await order(shown)).toEqual(["late", "mid", "early"]));
    // A visitor is never offered the author column.
    expect(await visitor.getByRole("radio", { name: "Author" }).count()).toBe(0);
  }, 30_000);
});
