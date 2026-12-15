// Right-click context menus across editable note layouts and the workspace rail, while preserving
// native browser context menus in the editor, public shared pages, Trash, Home Space cards, and on
// Shift+right-click.
import { expect, test } from "bun:test";

import { openRail } from "@test/e2e/steps";
import { describeE2E, eventually, rail, railViews, row, useApp } from "@test/e2e/support";

describeE2E("context menus", () => {
  const app = useApp();

  test("list layout: right-click pins, opens in new tab, and deletes a note", async () => {
    const note = await app.api.create({ title: "Context list note", body: "hello" });
    const page = await app.open(1280);
    const target = row(page, "Context list note");
    await target.waitFor();

    // Right-click opens the context menu and Pin moves the note into Pinned.
    await target.click({ button: "right" });
    const menu = page.getByRole("menu");
    await menu.waitFor();
    await menu.getByRole("menuitem", { name: "Pin" }).click();
    await page.getByRole("region", { name: "Pinned" }).waitFor();

    // Right-click opens "Open in new tab" at the note's URL.
    await row(page, "Context list note").click({ button: "right" });
    await page.getByRole("menu").waitFor();
    const [tab] = await Promise.all([
      page.context().waitForEvent("page"),
      page.getByRole("menuitem", { name: "Open in new tab" }).click(),
    ]);
    await tab.waitForLoadState("domcontentloaded");
    expect(new URL(tab.url()).searchParams.get("note")).toBe(note.id);
    await tab.close();

    // Right-click Delete removes the note from the list.
    await row(page, "Context list note").click({ button: "right" });
    await page.getByRole("menu").waitFor();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await row(page, "Context list note").waitFor({ state: "detached" });
  });

  test("cards, table, and pages layouts: right-click opens note context menu", async () => {
    const parent = await app.api.create({
      title: "Layout parent",
      body: "parent body",
      tags: ["ctx-layouts"],
    });
    await app.api.create({
      title: "Layout child",
      body: "child body",
      tags: ["ctx-layouts"],
      parent_id: parent.id,
    });

    // Cards (grid) layout
    const page = await app.open(1280, "/notes?q=%23ctx-layouts&layout=grid");
    const card = page
      .getByRole("navigation", { name: "Notes" })
      .locator("[data-slot=pad-card]", { hasText: "Layout child" });
    await card.waitFor();
    await card.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Pin" }).click();
    await eventually(async () => {
      await card.click({ button: "right" });
      await page.getByRole("menuitem", { name: "Unpin" }).waitFor();
      await page.keyboard.press("Escape");
    });

    // Table layout (unpin from table row context menu)
    await page.goto("/notes?q=%23ctx-layouts&layout=table");
    const tableRow = page.locator("tbody tr", { hasText: "Layout child" });
    await tableRow.waitFor();
    await tableRow.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Unpin" }).click();
    await eventually(async () => {
      await tableRow.click({ button: "right" });
      await page.getByRole("menuitem", { name: "Pin" }).waitFor();
      await page.keyboard.press("Escape");
    });

    // Pages layout
    await page.goto("/notes?q=%23ctx-layouts&layout=pages");
    const pageRow = page
      .getByRole("navigation", { name: "Notes" })
      .locator("[data-slot=pad-row]", { hasText: "Layout parent" });
    await pageRow.waitFor();
    await pageRow.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Pin" }).waitFor();
    await page.getByRole("menuitem", { name: "Open in new tab" }).waitFor();
    await page.keyboard.press("Escape");
  });

  test("board and sections layouts: right-click exposes Move to submenu", async () => {
    await app.api.create({
      title: "Board ctx note",
      body: "move me",
      tags: ["ctx-move", "status:todo"],
    });
    await app.api.create({
      title: "Doing anchor",
      body: "anchor",
      tags: ["ctx-move", "status:doing"],
    });

    // Board layout: right-click card and Move to -> Doing
    const page = await app.open(1280, "/notes?q=%23ctx-move&layout=board");
    const todoCol = page.getByRole("region", { name: "Todo" });
    const doingCol = page.getByRole("region", { name: "Doing" });
    const card = todoCol.locator("[data-slot=pad-card]", { hasText: "Board ctx note" });
    await card.waitFor();
    await card.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to" }).hover();
    await page.getByRole("menuitemradio", { name: "Doing" }).click();
    await doingCol.locator("[data-slot=pad-card]", { hasText: "Board ctx note" }).waitFor();

    // Sections layout: right-click row and Move to -> Todo
    await page.goto("/notes?q=%23ctx-move&layout=sections");
    const doingSection = page.getByRole("region", { name: "Doing" });
    const todoSection = page.getByRole("region", { name: "Todo" });
    const sectionRow = doingSection.getByRole("listitem").filter({ hasText: "Board ctx note" });
    await sectionRow.waitFor();
    await sectionRow.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to" }).hover();
    await page.getByRole("menuitemradio", { name: "Todo" }).click();
    await todoSection.getByRole("listitem").filter({ hasText: "Board ctx note" }).waitFor();
  });

  test("Home Recent section: right-click opens note context menu", async () => {
    await app.api.create({ title: "Home recent note", body: "recent" });
    const page = await app.open(1280, "/");
    const recent = page.getByRole("region", { name: "Recent" });
    const item = recent.getByRole("listitem").filter({ hasText: "Home recent note" });
    await item.waitFor();
    await item.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Open in new tab" }).waitFor();
    await page.getByRole("menuitem", { name: "Pin" }).waitFor();
    await page.getByRole("menuitem", { name: "Delete" }).waitFor();
    await page.keyboard.press("Escape");
  });

  test("rail views and rail pages: right-click opens actions, Open in new tab works, and rail pages expose Options button", async () => {
    const parent = await app.api.create({ title: "Rail hub", body: "hub" });
    await app.api.create({ title: "Rail sub", body: "sub", parent_id: parent.id });
    await app.api.saveView({ name: "Saved ctx view", query: "#ctx-view" });

    const page = await app.open(1280);
    const shown = await openRail(page);

    // Saved view context menu: Open in new tab + Duplicate
    const viewLink = railViews(page).getByRole("link", { name: "Saved ctx view", exact: true });
    await viewLink.waitFor();
    await viewLink.click({ button: "right" });
    await page.getByRole("menu").waitFor();
    const [viewTab] = await Promise.all([
      page.context().waitForEvent("page"),
      page.getByRole("menuitem", { name: "Open in new tab" }).click(),
    ]);
    await viewTab.waitForLoadState("domcontentloaded");
    expect(new URL(viewTab.url()).searchParams.get("q")).toBe("#ctx-view");
    await viewTab.close();

    await viewLink.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await railViews(page).getByRole("link", { name: "Saved ctx view copy" }).waitFor();

    // Rail page: exposes Options button for keyboard/touch and right-click context menu
    const pagesGroup = rail(page).getByRole("group", { name: "Pages" });
    const hubLink = pagesGroup.getByRole("link", { name: "Rail hub", exact: true });
    await hubLink.waitFor();
    await pagesGroup.getByRole("button", { name: 'Options for "Rail hub"' }).waitFor();

    await hubLink.click({ button: "right" });
    await page.getByRole("menu").waitFor();
    const [noteTab] = await Promise.all([
      page.context().waitForEvent("page"),
      page.getByRole("menuitem", { name: "Open in new tab" }).click(),
    ]);
    await noteTab.waitForLoadState("domcontentloaded");
    expect(new URL(noteTab.url()).searchParams.get("note")).toBe(parent.id);
    await noteTab.close();

    // Expand rail page and right-click subpage
    await shown.getByRole("button", { name: 'Open the pages under "Rail hub"' }).click();
    const subLink = pagesGroup.getByRole("link", { name: "Rail sub", exact: true });
    await subLink.waitFor();
    await subLink.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Pin" }).waitFor();
    await page.getByRole("menuitem", { name: "Delete" }).waitFor();
    await page.keyboard.press("Escape");
  });

  test("Shift+right-click lets native browser context menu through without opening custom menu", async () => {
    await app.api.create({ title: "Shift pass note", body: "shift" });
    const page = await app.open(1280);
    const target = row(page, "Shift pass note");
    await target.waitFor();

    await target.click({ button: "right", modifiers: ["Shift"] });
    expect(await page.getByRole("menu").count()).toBe(0);

    // dispatchEvent returns false iff any listener called preventDefault().
    const notPrevented = await target.evaluate((el) =>
      el.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          shiftKey: true,
          button: 2,
        }),
      ),
    );
    expect(notPrevented).toBe(true);
    expect(await page.getByRole("menu").count()).toBe(0);

    // Touch long-press does not open the custom menu either.
    await target.evaluate((el) => {
      const touch = new Touch({ identifier: 1, target: el, clientX: 20, clientY: 20 });
      el.dispatchEvent(
        new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [touch],
          targetTouches: [touch],
          changedTouches: [touch],
        }),
      );
    });
    await Bun.sleep(600);
    expect(await page.getByRole("menu").count()).toBe(0);
  });

  test("native browser menu is preserved in note editor, shared pages, Trash, and Home Space cards", async () => {
    const space = await app.api.create({
      title: "Ctx space",
      body: "# Ctx space\n\nEditor prose.",
      tags: ["kind:space"],
    });
    const trashed = await app.api.create({ title: "Ctx trashed", body: "bye" });
    await fetch(new URL(`/api/notes/${trashed.id}`, app.server.url), { method: "DELETE" });
    const { share } = await app.api.share(space.id);

    // Note editor Read and Write views
    const page = await app.open(1280, `/notes?note=${space.id}`);
    await page.getByRole("tabpanel").getByText("Editor prose.").click({ button: "right" });
    expect(await page.getByRole("menu").count()).toBe(0);

    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Body").click({ button: "right" });
    expect(await page.getByRole("menu").count()).toBe(0);

    // Home Space card
    await page.goto("/");
    const spaceCard = page
      .getByRole("region", { name: "Spaces" })
      .locator("[data-slot=pad-card]", { hasText: "Ctx space" });
    await spaceCard.waitFor();
    await spaceCard.click({ button: "right" });
    expect(await page.getByRole("menu").count()).toBe(0);

    // Trash row
    await page.goto("/trash");
    await page.getByText("Ctx trashed").click({ button: "right" });
    expect(await page.getByRole("menu").count()).toBe(0);

    // Public shared page (/s/:token)
    const visitor = await (await app.context(1280)).newPage();
    await visitor.goto(share.path);
    await visitor.getByText("Editor prose.").click({ button: "right" });
    expect(await visitor.getByRole("menu").count()).toBe(0);
  });
});
