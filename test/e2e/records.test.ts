// A page tagged kind:record holds entries that stay out of everyday lists: the rail counts them
// instead of listing them, and deleting the page says they will surface.
import { expect, test } from "bun:test";

import { describeE2E, useApp } from "@test/e2e/support";

describeE2E("pages of records", () => {
  const app = useApp();

  test("entries leave All notes and the rail's tree, come back with Include records, and the delete says so", async () => {
    const ledger = await app.api.create({ title: "Ledger", body: "", tags: ["kind:record"] });
    await app.api.create({ title: "Coffee entry", body: "", parent_id: ledger.id });
    await app.api.create({ title: "Tea entry", body: "", parent_id: ledger.id });
    await app.api.create({ title: "Loose note", body: "" });

    const page = await app.open(1280, "/notes");
    await page.getByText("Loose note").first().waitFor();
    expect(await page.getByText("Coffee entry").count()).toBe(0);
    // The rail counts them, and does not open onto them.
    const rail = page.locator('[data-slot="pad-rail-name"]', { hasText: "Ledger" });
    await rail.waitFor();
    expect(await page.getByRole("button", { name: /Open the pages under "Ledger"/ }).count()).toBe(
      0,
    );

    await page.getByRole("switch", { name: "Include records" }).click();
    await page.getByText("Coffee entry").first().waitFor();

    // Asking to delete the page warns of what surfaces.
    await page.goto(new URL(`/?note=${ledger.id}`, page.url()).toString());
    await page.getByPlaceholder("Title").waitFor();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByText(/holds 2 records/).waitFor();
    expect(await dialog.textContent()).toContain("show up in your lists again");
  });
});
