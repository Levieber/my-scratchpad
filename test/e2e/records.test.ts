// A page tagged kind:records holds entries that stay out of everyday lists: the rail counts them
// instead of listing them, and deleting the page says they will surface.
import { expect, test } from "bun:test";

import { describeE2E, eventually, useApp } from "@test/e2e/support";

describeE2E("pages of records", () => {
  const app = useApp();

  test("entries leave All notes and the rail's tree, come back with Include records, and the delete says so", async () => {
    const ledger = await app.api.create({ title: "Ledger", body: "", tags: ["kind:records"] });
    await app.api.create({ title: "Coffee entry", body: "", parent_id: ledger.id });
    await app.api.create({ title: "Tea entry", body: "", parent_id: ledger.id });
    await app.api.create({ title: "Loose note", body: "" });

    const page = await app.open(1280, "/notes");
    await page.getByText("Loose note").first().waitFor();
    expect(await page.getByText("Coffee entry").count()).toBe(0);
    // The rail counts them at any depth, and does not open onto them.
    const deep = await app.api.create({ title: "Deeper", body: "", parent_id: ledger.id });
    await app.api.create({ title: "Deepest", body: "", parent_id: deep.id });
    const rail = page.locator('[data-slot="pad-rail-name"]', { hasText: "Ledger" });
    await rail.waitFor();
    expect(await page.getByRole("button", { name: /Open the pages under "Ledger"/ }).count()).toBe(
      0,
    );

    const item = page.locator('[data-slot="pad-rail-entry"]', { hasText: "Ledger" });
    await item.locator('[data-slot="pad-rail-count"]', { hasText: /^4$/ }).waitFor();

    await page.getByRole("switch", { name: "Include records" }).click();
    await page.getByText("Coffee entry").first().waitFor();

    // Asking to delete the page warns of what surfaces.
    await page.goto(new URL(`/?note=${ledger.id}`, page.url()).toString());
    await page.getByPlaceholder("Title").waitFor();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByText(/holds 4 records/).waitFor();
    expect(await dialog.textContent()).toContain("show up in your lists again");
    await dialog.getByRole("button", { name: "Cancel" }).click();
  });

  test("Home's recent notes leave the entries out", async () => {
    const book = await app.api.create({ title: "Readings log", body: "", tags: ["kind:records"] });
    await app.api.create({ title: "Reading entry", body: "", parent_id: book.id });
    await app.api.create({ title: "Plain recent", body: "" });
    const page = await app.open(1280, "/");
    await page.getByText("Plain recent").first().waitFor();
    expect(await page.getByText("Reading entry").count()).toBe(0);
  });

  test("a note's menu makes it a page of records, and takes it back", async () => {
    const note = await app.api.create({ title: "Readings", body: "" });
    const page = await app.open(1280, "/notes");
    await page.getByText("Readings").first().waitFor();
    await page
      .getByRole("button", { name: /^Options for "Readings"/ })
      .first()
      .click();
    await page.getByRole("menuitem", { name: /Make a page of records/ }).click();
    await eventually(async () =>
      expect((await app.api.get(note.id)).tags).toContain("kind:records"),
    );
    await page
      .getByRole("button", { name: /^Options for "Readings"/ })
      .first()
      .click();
    await page.getByRole("menuitem", { name: /Stop being a page of records/ }).click();
    await eventually(async () =>
      expect((await app.api.get(note.id)).tags).not.toContain("kind:records"),
    );
  });
});
