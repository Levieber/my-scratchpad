// Where focus and keys go when an action moves things around: a note pinned from its menu, the way
// back from another page, keys pressed as a menu opens.
import { expect, test } from "bun:test";

import { describeE2E, eventually, focused, row, useApp } from "@test/e2e/support";

describeE2E("focus and keys", () => {
  const app = useApp();

  test("Pin and Unpin from a note's menu leave focus on its Options, in its new place", async () => {
    await app.api.create({ title: "Pin by keys", body: "x" });
    const page = await app.open(1280);
    const options = 'Options for "Pin by keys"';
    await row(page, "Pin by keys").getByRole("button", { name: options }).focus();

    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Pin" }).waitFor();
    await page.keyboard.press("Enter");
    await page.getByRole("region", { name: "Pinned" }).waitFor();
    await eventually(async () =>
      expect(await focused(page)).toEqual({ name: options, section: "Pinned" }),
    );

    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Unpin" }).waitFor();
    await page.keyboard.press("Enter");
    await page.getByRole("region", { name: "Pinned" }).waitFor({ state: "detached" });
    await eventually(async () =>
      expect(await focused(page)).toEqual({ name: options, section: "Today" }),
    );
  });

  test("Enter, then an arrow with no wait, reaches the item on a note's menu", async () => {
    await app.api.create({ title: "Keys at once", body: "x" });
    const page = await app.open(1280);
    await row(page, "Keys at once")
      .getByRole("button", { name: 'Options for "Keys at once"' })
      .focus();
    // Pin, then Share…: a key lost on the trigger would leave Enter closing the menu instead.
    for (const key of ["Enter", "ArrowDown", "Enter"]) await page.keyboard.press(key);
    await page.getByRole("dialog", { name: /Share/ }).waitFor();
  });

  test("Escape right after a click on a menu's trigger closes the menu as it opens", async () => {
    await app.api.create({ title: "Escape at once", body: "x" });
    const page = await app.open(1280);
    const options = row(page, "Escape at once").getByRole("button", {
      name: 'Options for "Escape at once"',
    });
    await options.waitFor();
    // A pressed menu opens on the next frame: a slow one, so the key always comes first.
    await page.evaluate(() => {
      window.requestAnimationFrame = (run) => window.setTimeout(() => run(performance.now()), 150);
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
    });
    // Watched from before the press, closely: it is open for a few frames at most.
    const opened = page.waitForFunction(() => document.querySelector("[role=menu]"), null, {
      polling: 10,
    });
    await options.click();
    await page.keyboard.press("Escape");
    await opened;
    await page.getByRole("menu").waitFor({ state: "detached" });
    await eventually(async () =>
      expect((await focused(page)).name).toBe('Options for "Escape at once"'),
    );
  });

  test("a menu opened by a press held a while takes the next key at once", async () => {
    await app.api.create({ title: "Held press", body: "x" });
    const page = await app.open(1280);
    await row(page, "Held press").getByRole("button", { name: 'Options for "Held press"' }).hover();
    await page.mouse.down();
    const menu = page.getByRole("menu");
    await menu.waitFor();
    await eventually(async () =>
      expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true),
    );
    // Let go, it is a click, with the menu already open.
    await page.mouse.up();
    await page.keyboard.press("ArrowDown");
    // Well under the second after which keys held for nothing are let go (lib/held-keys.ts).
    await page.locator("[role=menuitem][data-highlighted]").waitFor({ timeout: 500 });
  });

  for (const path of ["/settings", "/agents", "/shared", "/trash"] as const)
    test(`opened at ${path}, Back to notes shows the list`, async () => {
      const title = `Seen from ${path}`;
      await app.api.create({ title, body: "x" });
      const page = await app.open(1280, path);
      await page.getByRole("button", { name: "Back to notes" }).click();
      await page.getByRole("button", { name: title, exact: true }).waitFor();
      expect(new URL(page.url()).pathname).toBe("/notes");
    });

  test("opened at Shared, a note opened from Shared shows that note", async () => {
    const note = await app.api.create({ title: "Shared from Shared", body: "the shared body" });
    await app.api.share(note.id);
    // Shared was promoted out of /settings into its own /shared page in #115.
    const page = await app.open(1280, "/shared");
    await page.getByRole("button", { name: "Shared from Shared", exact: true }).click();
    await page.getByRole("tabpanel").getByText("the shared body").waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Shared from Shared");
  });
});
