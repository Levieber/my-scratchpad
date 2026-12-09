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

  for (const path of ["/settings", "/shared", "/trash"] as const)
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
