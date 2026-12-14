// A picker's options mark the focused one at once: a ring that animates trails behind the arrow keys.
import { expect, test } from "bun:test";

import { describeE2E, openNote, useApp } from "@test/e2e/support";

describeE2E("picker focus ring", () => {
  const app = useApp();

  test("moves with the arrow keys without animating, in a picker", async () => {
    await app.api.create({ title: "Pick", tags: ["release"] });
    const page = await app.open(1280);
    const animated = () =>
      page.evaluate(() => getComputedStyle(document.activeElement!).transitionDuration);

    await openNote(page, "Pick");
    const sheet = page.locator('[data-slot="pad-note-sheet"]');
    await sheet.getByRole("button", { name: /^Properties/ }).click();
    const drawer = page.getByRole("dialog", { name: "Properties" });
    await drawer.getByRole("button", { name: /^Type: / }).click();
    await page.getByRole("radio", { name: "Text", exact: true }).waitFor();
    await page.keyboard.press("ArrowDown");
    expect(await animated()).toBe("0s");
  });
});
