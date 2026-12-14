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
    // The picker focuses an option a frame after showing them, and an arrow key meant for the
    // options must not reach the button that opened it, which does animate.
    const focused = () =>
      page.evaluate(() =>
        document.activeElement?.getAttribute("role") === "radio"
          ? document.activeElement.textContent
          : null,
      );
    await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "radio");
    const first = await focused();
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(
      (before) =>
        document.activeElement?.getAttribute("role") === "radio" &&
        document.activeElement.textContent !== before,
      first,
    );
    expect(await animated()).toBe("0s");
  });
});
