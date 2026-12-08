// The rules a phone and its owner's settings need, measured on the rendered page rather than
// approximated from the CSS (test/web/styles.test.ts holds what the CSS alone can prove).
import { expect, test } from "bun:test";

import { describeE2E, eventually, openNote, useApp, violations } from "@test/e2e/support";

const WIDTHS = [320, 390, 1280];

describeE2E("layout", () => {
  const app = useApp();

  for (const width of WIDTHS)
    test(`at ${width} px: no sideways scroll, 24 px targets, 16 px fields`, async () => {
      await app.api.create({
        title: `A long title that has to wrap somewhere on a phone ${width}`,
        body: "- [ ] one\n- [x] two",
        tags: ["layout", "a-rather-long-tag-name"],
        kind: "reference",
      });
      const page = await app.open(width);
      const screens: Record<string, string[]> = {};
      screens["list"] = await violations(page);

      await page.getByRole("combobox", { name: "Search" }).fill("long title");
      await page.getByRole("button", { name: "Save this search" }).click();
      screens["naming a view"] = await violations(page);
      await page.keyboard.press("Escape");
      // Each next step once what it opened has closed: a popover or menu still animating out can
      // take the next click, and the step then waits for a target it never reaches.
      await page.getByRole("textbox", { name: "View name" }).waitFor({ state: "detached" });
      await page.getByRole("combobox", { name: "Search" }).fill("");

      await page
        .getByRole("button", { name: /^Options for/ })
        .first()
        .click();
      await page.getByRole("menu").waitFor();
      screens["menu"] = await violations(page);
      await page.keyboard.press("Escape");
      await page.getByRole("menu").waitFor({ state: "detached" });

      await openNote(page, `A long title that has to wrap somewhere on a phone ${width}`);
      await page.getByPlaceholder("Title").waitFor();
      screens["editor"] = await violations(page);

      // On a phone the editor's actions are in one menu, so the title keeps the row.
      const action = async (name: string) => {
        if (width >= 721) {
          await page.getByRole("button", { name, exact: true }).click();
          return;
        }
        await page.getByRole("button", { name: "More actions" }).click();
        await page.getByRole("menu").getByText(name, { exact: true }).click();
        // The screen it opens, once the menu has closed over it.
        await page.getByRole("menu").waitFor({ state: "detached" });
      };
      if (width < 721) {
        await page.getByRole("button", { name: "More actions" }).click();
        await page.getByRole("menu").waitFor();
        screens["editor menu"] = await violations(page);
        await page.keyboard.press("Escape");
        // Reopened during its closing animation, Base UI's menu can be left half closed.
        await page.getByRole("menu").waitFor({ state: "detached" });
      }

      await action("Delete");
      await page.getByRole("alertdialog").waitFor();
      screens["delete dialog"] = await violations(page);
      await page.getByRole("button", { name: "Cancel" }).click();
      await page.getByRole("alertdialog").waitFor({ state: "detached" });

      await action("History");
      await page.getByRole("region", { name: "History" }).waitFor();
      screens["history"] = await violations(page);
      await page.getByRole("tab", { name: "Read" }).click();
      await page
        .getByRole("article", { name: "This version" })
        .getByRole("checkbox")
        .first()
        .waitFor();
      screens["history read"] = await violations(page);
      await page.getByRole("tab", { name: "Changes" }).click();
      await page.getByRole("article", { name: "Changes in this version" }).waitFor();
      screens["history changes"] = await violations(page);

      await page.goto("/settings");
      await page.getByRole("heading", { name: "Settings" }).waitFor();
      await page.getByRole("heading", { name: "Data" }).waitFor();
      screens["settings"] = await violations(page);

      expect(screens).toEqual({
        list: [],
        "naming a view": [],
        menu: [],
        editor: [],
        ...(width < 721 && { "editor menu": [] }),
        "delete dialog": [],
        history: [],
        "history read": [],
        "history changes": [],
        settings: [],
      });
      // Every screen of the app, one after the other: past the default 5 s on a CI runner.
    }, 20_000);

  test("on a phone the title keeps the toolbar's one row, and the actions work from its menu", async () => {
    const note = await app.api.create({ title: "Toolbar on a phone" });
    const page = await app.open(320, `/?note=${note.id}`);
    const title = page.getByPlaceholder("Title");
    const back = page.getByRole("button", { name: "Back to list" });
    const more = page.getByRole("button", { name: "More actions" });
    // One row: their middles line up, give or take a pixel or two of the input's own height.
    const middle = async (l: typeof title) => {
      const box = (await l.boundingBox())!;
      return box.y + box.height / 2;
    };
    for (const control of [title, more])
      expect(Math.abs((await middle(control)) - (await middle(back)))).toBeLessThan(4);
    expect((await title.boundingBox())!.width).toBeGreaterThan(150);
    for (const name of ["Reference", "Pin", "History", "Delete"])
      expect(await page.getByRole("button", { name, exact: true }).count()).toBe(0);

    await more.click();
    // Each time as a person's next tap would come: after the menu has closed. Reopened during its
    // closing animation, Base UI's menu can be left half closed, which no finger is fast enough for.
    const closed = () => page.getByRole("menu").waitFor({ state: "detached" });
    await page.getByRole("menuitem", { name: "Pin" }).click();
    await closed();
    await more.click();
    await page.getByRole("menuitem", { name: "Unpin" }).waitFor();
    await page.keyboard.press("Escape");
    await closed();
    await more.click();
    await page.getByRole("menuitemcheckbox", { name: "Reference" }).click();
    await eventually(
      async () => expect((await app.api.get(note.id)).kind).toBe("reference"),
      8_000,
    );
  }, 20_000);

  test("keyboard only: from the list to the editor, then delete the note", async () => {
    const note = await app.api.create({ body: "keyboard only" });
    const page = await app.open();
    const focused = () =>
      page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el?.getAttribute("aria-label") ?? el?.innerText ?? "";
      });
    /** Tabs forward until the focused element's name passes `match`. */
    const tabTo = async (match: (name: string) => boolean) => {
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press("Tab");
        if (match(await focused())) return;
      }
      throw new Error("never reached by Tab");
    };

    await tabTo((name) => name.startsWith("keyboard only"));
    await page.keyboard.press("Enter");
    await page.getByPlaceholder("Title").waitFor();
    // An existing note opens in Read.
    await page.getByRole("tabpanel").getByText("keyboard only").waitFor();

    await tabTo((name) => name === "Delete");
    await page.keyboard.press("Enter");
    // A dialog of the page (not the browser's confirm): focus moves into it and stays there.
    const dialog = page.getByRole("alertdialog");
    await dialog.waitFor();
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await tabTo((name) => name === "Delete");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Enter");
    await page.getByPlaceholder("Title").waitFor({ state: "detached" });
    await eventually(() => expect(app.api.get(note.id)).rejects.toThrow(/404/));
  });
});
