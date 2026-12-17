// A formula reading a note's own past, in the blocks of that note in a real browser.
import { expect, test } from "bun:test";

import { describeE2E, eventually, openNote, useApp } from "@test/e2e/support";

describeE2E("history in a note's blocks", () => {
  const app = useApp();

  test('history("this", …) reads the note holding a card or a view', async () => {
    const body = [
      "```pad-total",
      'query = "#flat"',
      `total = 'Peak = history("this", "rent", max(value))'`,
      "```",
      "",
      "```pad-view v2",
      'query = "#flat"',
      'layout = "table"',
      `formulas = ['host = history("this", "rent", min(value))']`,
      'properties = ["host"]',
      "```",
    ].join("\n");
    await app.api.create({ title: "Other", tags: ["flat"] });
    const note = await app.api.create({ title: "Lease", body, tags: ["rent:4200"] });
    await app.api.update(note.id, { tags: ["rent:5100"] });
    const page = await app.open(1280);
    await openNote(page, "Lease");
    const card = page.locator('[data-slot="pad-total"]');
    await eventually(async () => expect(await card.innerText()).toContain("5,100"));
    await eventually(async () =>
      expect(await page.getByRole("row").filter({ hasText: "Other" }).innerText()).toContain(
        "5,100",
      ),
    );
  });
});
