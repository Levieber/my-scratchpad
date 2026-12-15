// Every menu, dialog, popover and choice holds its WAI-ARIA pattern: roles, names, states, and the
// keys a person presses, checked by ui-sdk's `checkPattern` in the real browser (test/e2e/a11y.ts).
// A redesign or a library swap that breaks one fails here.
import { expect, test } from "bun:test";

import { patternProblems } from "@test/e2e/a11y";
import { hiddenPages } from "@test/e2e/steps";
import { describeE2E, eventually, openNote, saveViewDialog, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const OPEN_MENU = "[role=menu]";
const OPEN_DIALOG = "[role=dialog]";

/**
 * Closes what the check left open (it reopens a popup to try Enter on its trigger), and waits for
 * it to go before the next one opens.
 */
async function gone(page: Page) {
  const open = page.locator(`${OPEN_MENU}, ${OPEN_DIALOG}, [role=alertdialog]`);
  if (await open.count()) await page.keyboard.press("Escape");
  await open.first().waitFor({ state: "detached" });
}

describeE2E("WAI-ARIA patterns", () => {
  const app = useApp();

  test("a note's menu, on the board, where Pin keeps the card in its place", async () => {
    // In the list, Pin moves the note into Pinned and focus follows it to its new Options
    // (focus.test.ts), not to the trigger the checker holds, which is gone.
    await app.api.create({ title: "Board menu", body: "x", tags: ["boardmenu", "status:todo"] });
    const page = await app.open(1280, "/?q=%23boardmenu&layout=board");
    await page.getByRole("button", { name: 'Options for "Board menu"' }).click();
    expect(await patternProblems(page, OPEN_MENU, "menu")).toEqual([]);
  });

  test("a note's right-click context menu, on the board", async () => {
    await app.api.create({
      title: "Board ctx pattern",
      body: "x",
      tags: ["boardctx", "status:todo"],
    });
    const page = await app.open(1280, "/?q=%23boardctx&layout=board");
    await page
      .locator("[data-slot=pad-card]", { hasText: "Board ctx pattern" })
      .click({ button: "right" });
    expect(await patternProblems(page, OPEN_MENU, "menu")).toEqual([]);
  });

  test("the editor's menu, on a phone", async () => {
    const note = await app.api.create({ title: "Phone menu", body: "x" });
    const page = await app.open(390, `/?note=${note.id}`);
    await page.getByRole("button", { name: "More actions" }).click();
    expect(await patternProblems(page, OPEN_MENU, "menu")).toEqual([]);
  });

  test("the menu of a deep note's hidden pages", async () => {
    const deep = await app.api.chain(["Path one", "Path two", "Path three", "Path four"]);
    const page = await app.open(1280, `/?note=${deep.id}`);
    await hiddenPages(page).waitFor();
    // The page its first item opens never arrives: once there, with one page above it, no page is
    // hidden and the trigger is gone, so where an item's Enter puts focus couldn't be read.
    await page.route(/\/api\/notes\/[^/?]+$/, () => {});
    await hiddenPages(page).click();
    expect(await patternProblems(page, OPEN_MENU, "menu")).toEqual([]);
  });

  test("a view's menu", async () => {
    await app.api.saveView({ name: "Menu view", query: "#x" });
    const page = await app.open(1280);
    await page.getByRole("button", { name: 'Options for the view "Menu view"' }).click();
    expect(await patternProblems(page, OPEN_MENU, "menu")).toEqual([
      // Its first item, Rename…, opens a dialog, and focus goes into it, as APG's menu button
      // allows; the checker expects it back on the trigger.
      "button: focus should return here when an item's Enter closes the menu, but went to input (APG menu button).",
    ]);
  });

  test("the delete dialog, and the share dialog with its checkbox", async () => {
    // A note it links to, so the share dialog offers to share it along, with its checkbox.
    await app.api.create({ title: "Linked", body: "x" });
    await app.api.create({ title: "Dialogs", body: "See [[Linked]]" });
    const page = await app.open(1280);
    await openNote(page, "Dialogs");
    await page.getByPlaceholder("Title").waitFor();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    expect(await patternProblems(page, "[role=alertdialog]", "alertdialog")).toEqual([]);
    await gone(page);

    // The note takes the canvas: its row's menu is back in the list.
    await page.getByRole("button", { name: "Back to list" }).click();
    await page.getByRole("button", { name: 'Options for "Dialogs"' }).click();
    await page.getByRole("menuitem", { name: "Share…" }).click();
    const share = page.getByRole("dialog", { name: /Share/ });
    await share.getByRole("checkbox").waitFor();
    expect(await patternProblems(page, `${OPEN_DIALOG} [role=checkbox]`, "checkbox")).toEqual([]);
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
  });

  test("the view dialogs: rename, change search, delete", async () => {
    await app.api.saveView({ name: "Dialog view", query: "#x" });
    const page = await app.open(1280);
    const options = page.getByRole("button", { name: 'Options for the view "Dialog view"' });
    for (const item of ["Rename…", "Change search…", "Delete view…"]) {
      await options.click();
      await page.getByRole("menuitem", { name: item }).click();
      const [selector, pattern] =
        item === "Delete view…"
          ? (["[role=alertdialog]", "alertdialog"] as const)
          : ([OPEN_DIALOG, "dialog"] as const);
      await page.locator(selector).waitFor();
      expect({ item, problems: await patternProblems(page, selector, pattern) }).toEqual({
        item,
        problems: [],
      });
      await gone(page);
    }
  });

  test("the token dialog", async () => {
    const page = await (await app.context(1280)).newPage();
    await page.route("**/api/**", (r) =>
      r.fulfill({ status: 401, json: { error: "unauthorized", message: "A token is needed" } }),
    );
    await page.goto("/");
    await page.getByRole("dialog", { name: "Access token" }).waitFor();
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([
      // Nothing works without the token, so it can't be dismissed (shell/token-dialog.tsx).
      "div[role=dialog]: Escape should close it (APG dialog (modal)).",
    ]);
  });

  test("the popovers, and Save view's dialog: the tag picker, naming a search, the board's Columns", async () => {
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        app.api.create({ title: `Popover ${i}`, body: "x", tags: [`pop-${i}`, "status:todo"] }),
      ),
    );
    const page = await app.open(1280);
    await page.getByRole("button", { name: /^All \d+ tags$/ }).click();
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
    await gone(page);

    await page.getByRole("combobox", { name: "Search" }).fill("Popover");
    // A dialog: the header's Save view folds into a phone's menu, which can't anchor a
    // popover.
    await saveViewDialog(page);
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
    await gone(page);

    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Board" })
      .click();
    await page.getByRole("button", { name: /^Columns/ }).click();
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
  });

  test("the properties chip: its popover and the tabs in it", async () => {
    await app.api.create({
      title: "Pattern props",
      body: "x",
      tags: ["propcheck", "due:2031-02-03"],
    });
    const page = await app.open(1280, "/?q=%23propcheck");
    await page.getByRole("button", { name: "Properties", exact: true }).click();
    await page.getByRole("tab", { name: "Highlights" }).waitFor();
    expect(await patternProblems(page, "[role=tablist]", "tabs")).toEqual([]);
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
  });

  test("the Space picker: its popover, and the choice in it", async () => {
    for (let i = 0; i < 5; i++) {
      const space = await app.api.create({ title: `Pattern space ${i}`, tags: ["kind:space"] });
      await app.api.create({ title: `In ${i}`, tags: ["spaced"], parent_id: space.id });
    }
    const page = await app.open(1280, "/notes?q=%23spaced");
    await page.getByRole("button", { name: /^Space/ }).click();
    expect(
      await patternProblems(page, '[role=radiogroup][aria-label="Spaces"]', "radio-group"),
    ).toEqual([]);
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
  });

  // At the shorter height the popover opens to the side. The check tabs out of it, then focuses back
  // into it: a popover that lingers after closing takes the focus, and drops it to the body.
  for (const height of [800, 650])
    test(`Settings' time zone picker at ${height} px: its popover, and the choice in it`, async () => {
      const page = await app.open(1280, "/settings");
      await page.setViewportSize({ width: 1280, height });
      await page.getByRole("button", { name: /^Time zone/ }).click();
      // Narrowed: the check walks every radio with the arrow keys.
      await page.getByRole("searchbox", { name: "Find a time zone" }).fill("europe/l");
      expect(
        await patternProblems(page, '[role=radiogroup][aria-label="Time zones"]', "radio-group"),
      ).toEqual([]);
      expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
    });

  test("History's tabs", async () => {
    const note = await app.api.create({ title: "Tabs", body: "one" });
    await app.api.update(note.id, { body: "two" }, "someone-else");
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByRole("button", { name: "History", exact: true }).click();
    await page.getByRole("tab", { name: "Read" }).waitFor();
    expect(await patternProblems(page, "[role=tablist]", "tabs")).toEqual([]);
  });

  test("the choices: theme, layout, filters; and the search's combobox", async () => {
    await app.api.create({ title: "Choices", body: "x", tags: ["choice"] });
    const page = await app.open(1280);
    for (const name of ["Theme", "Layout", "Author"])
      expect({
        name,
        problems: await patternProblems(
          page,
          `[role=radiogroup][aria-label="${name}"]`,
          "radio-group",
        ),
      }).toEqual({ name, problems: [] });
    // Its suggestions open on what is typed: tags after a #.
    await page.getByRole("combobox", { name: "Search" }).fill("#");
    expect(await patternProblems(page, "[role=combobox]", "combobox")).toEqual([]);
  });

  test("the [[ link list, which the textarea drives, and the Link to note dialog", async () => {
    const space = await app.api.create({ title: "Pattern link space", tags: ["kind:space"] });
    await app.api.create({
      title: "Linkable",
      body: "x",
      parent_id: space.id,
      tags: ["pat-link"],
    });
    await app.api.create({ title: "Linking", body: "" });
    const page = await app.open(1280);
    await openNote(page, "Linking");
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Body").click();
    await page.keyboard.type("[[Link");
    const list = page.getByRole("listbox", { name: "Link to a note" });
    await eventually(async () => expect(await list.count()).toBe(1));
    expect(await page.getByLabel("Body").getAttribute("aria-controls")).toBe(
      await list.getAttribute("id"),
    );
    // Focus never leaves the textarea, which points at the lit option (links.test.ts), so the
    // list and its options take none. Everything else of the pattern holds.
    expect(await patternProblems(page, "[role=listbox]", "listbox")).toEqual([
      expect.stringContaining("has no tab stop"),
      expect.stringContaining("can't take focus"),
    ]);

    await page.keyboard.press("Escape");
    await list.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Link to note" }).click();
    await page.getByRole("dialog", { name: "Link to note" }).waitFor();
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
  });

  test("the editor's rename-links prompt checkbox", async () => {
    const target = await app.api.create({ title: "Old pattern title", body: "x" });
    await app.api.create({ title: "Linker", body: "See [[Old pattern title]]." });
    const page = await app.open(1280, `/?note=${target.id}`);
    await page.getByPlaceholder("Title").fill("New pattern title");
    await page.getByRole("region", { name: "Update links" }).getByRole("checkbox").waitFor();
    expect(
      await patternProblems(page, 'section[aria-label="Update links"] [role=checkbox]', "checkbox"),
    ).toEqual([]);
  });

  test("Agents' note filter, and a session opened", async () => {
    await app.api.create({ title: "Pattern by an agent", body: "x" });
    const page = await app.open(1280, "/agents");
    await page.getByRole("button", { name: /^Note:/ }).click();
    await page.getByRole("dialog", { name: "Pick a note or view" }).waitFor();
    expect(await patternProblems(page, OPEN_DIALOG, "dialog")).toEqual([]);
    await gone(page);
    const session = page.getByRole("button", { name: /^agent/ });
    expect(await session.first().getAttribute("aria-expanded")).toBe("false");
    await session.first().click();
    expect(await session.first().getAttribute("aria-expanded")).toBe("true");
    await page.getByRole("list", { name: "Changes by agent" }).waitFor();
  });

  test("Shared's revoke dialog and Trash's delete/empty dialogs and phone menu", async () => {
    const [shared, trashed] = await Promise.all([
      app.api.create({ title: "Pattern shared", body: "x" }),
      app.api.create({ title: "Pattern trashed", body: "x" }),
    ]);
    await app.api.share(shared.id);
    await fetch(new URL(`/api/notes/${trashed.id}`, app.server.url), { method: "DELETE" });

    const page = await app.open(1280, "/shared");
    await page.getByRole("button", { name: 'Revoke "Pattern shared"' }).click();
    await page.getByRole("alertdialog").waitFor();
    expect(await patternProblems(page, "[role=alertdialog]", "alertdialog")).toEqual([]);
    await gone(page);

    await page.goto("/trash");
    await page.getByRole("button", { name: 'Delete "Pattern trashed" forever' }).click();
    await page.getByRole("alertdialog").waitFor();
    expect(await patternProblems(page, "[role=alertdialog]", "alertdialog")).toEqual([]);
    await gone(page);

    await page.getByRole("button", { name: "Empty trash" }).click();
    await page.getByRole("alertdialog").waitFor();
    expect(await patternProblems(page, "[role=alertdialog]", "alertdialog")).toEqual([]);
    await gone(page);

    const phone = await app.open(390, "/trash");
    await phone.getByText("Pattern trashed").waitFor();
    await phone.getByRole("button", { name: "More actions" }).click();
    expect(await patternProblems(phone, OPEN_MENU, "menu")).toEqual([
      // Its only item, Empty trash, opens an alertdialog, so Enter moves focus into the dialog.
      'button: focus should return here when an item\'s Enter closes the menu, but went to button "Cancel" (APG menu button).',
    ]);
  }, 25_000);
});
