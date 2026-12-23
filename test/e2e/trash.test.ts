// Deleting in the app: a view's delete asks first and lives in its menu, every delete offers
// Undo, and Settings › Recently deleted restores or ends what was deleted.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  openNote,
  railViews,
  row,
  saveViewDialog,
  test,
  useApp,
  violations,
} from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { View } from "@/shared/domain";
import type { Trash } from "@/shared/trash";

describeE2E("recently deleted", () => {
  const app = useApp();

  const api = async <T>(method: string, path: string, body?: unknown) => {
    const res = await fetch(new URL(path, app.server.url), {
      method,
      headers: { "content-type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return (res.status === 204 ? null : await res.json()) as T;
  };
  const views = () => api<View[]>("GET", "/api/views");
  const trash = () => api<Trash>("GET", "/api/trash");

  // The rail's views, where a view is a place: a link.
  const viewsGroup = railViews;
  const menuOf = (page: Page, name: string) =>
    page.getByRole("button", { name: `Options for the view "${name}"` });

  test("a view in the rail has no one-click delete: its menu asks first, naming the search and layout, then offers Undo", async () => {
    await api("POST", "/api/views", {
      name: "Checklists",
      query: "#home #reference",
      layout: "grid",
    });
    const page = await app.open(1280);
    await viewsGroup(page).getByRole("link", { name: "Checklists", exact: true }).waitFor();
    expect(await page.getByRole("button", { name: /^Delete view/ }).count()).toBe(0);

    await menuOf(page, "Checklists").click();
    const menu = page.getByRole("menu");
    for (const item of ["Rename…", "Change search…", "Layout: grid", "Duplicate", "Delete view…"])
      await menu.getByRole("menuitem", { name: item }).waitFor();
    await menu.getByRole("menuitem", { name: "Delete view…" }).click();

    const dialog = page.getByRole("alertdialog");
    await dialog.getByText('Delete the view "Checklists"?').waitFor();
    const said = await dialog.textContent();
    expect(said).toContain("#home #reference");
    expect(said).toContain("as a grid");
    expect(said).toContain("Your notes stay");
    await dialog.getByRole("button", { name: "Delete view" }).click();

    await viewsGroup(page)
      .getByRole("link", { name: "Checklists", exact: true })
      .waitFor({ state: "detached" });
    const toast = page.getByText('Deleted the view "Checklists"');
    await toast.waitFor();
    await eventually(async () =>
      expect((await trash()).views.map((v) => v.name)).toEqual(["Checklists"]),
    );
    await page.getByRole("button", { name: "Undo" }).click();
    await viewsGroup(page).getByRole("link", { name: "Checklists", exact: true }).waitFor();
    expect((await views()).find((v) => v.name === "Checklists")).toMatchObject({ layout: "grid" });
    expect((await trash()).views).toEqual([]);
  }, 20_000);

  test("a rename keeps the view; a name another view has, or one in the trash, is refused and said why", async () => {
    const kept = await api<View>("POST", "/api/views", { name: "Inbox", query: "#inbox" });
    await api("POST", "/api/views", { name: "Today", query: "#today" });
    const gone = await api<View>("POST", "/api/views", { name: "Someday", query: "#someday" });
    await api("DELETE", `/api/views/${gone.id}`);
    const page = await app.open(1280);

    await menuOf(page, "Inbox").click();
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    const field = page.getByRole("textbox", { name: "View name" });
    await field.fill("Today");
    await page.getByRole("button", { name: "Rename", exact: true }).click();
    await page.getByText("A view with this name already exists").waitFor();
    await field.fill("Someday");
    await page.getByRole("button", { name: "Rename", exact: true }).click();
    await page.getByText("A view in Recently deleted has this name").waitFor();
    await field.fill("Mail");
    await page.getByRole("button", { name: "Rename", exact: true }).click();
    await viewsGroup(page).getByRole("link", { name: "Mail", exact: true }).waitFor();
    expect((await views()).find((v) => v.id === kept.id)?.name).toBe("Mail");

    // Saving the search in force under the trashed view's name is refused the same way.
    await page.getByRole("combobox", { name: "Search" }).fill("#elsewhere");
    await saveViewDialog(page);
    await page.getByRole("textbox", { name: "View name" }).fill("someday");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("A view in Recently deleted has this name").waitFor();
  }, 20_000);

  test("Duplicate saves the view again under a free name", async () => {
    await api("POST", "/api/views", { name: "Reading", query: "#read", layout: "table" });
    const page = await app.open(1280);
    await menuOf(page, "Reading").click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Reading copy")).toMatchObject({
        query: "#read",
        layout: "table",
      }),
    );
  });

  test("Change search… saves a new search for the view; it keeps its name and layout", async () => {
    await api("POST", "/api/views", { name: "Searching", query: "#before", layout: "grid" });
    const page = await app.open(1280);
    await menuOf(page, "Searching").click();
    await page.getByRole("menuitem", { name: "Change search…" }).click();
    const search = page.getByRole("dialog").getByRole("textbox", { name: "Search" });
    expect(await search.inputValue()).toBe("#before");
    await search.fill("#due<soon");
    await page
      .getByRole("dialog")
      .getByText(/"soon" isn't a date/)
      .waitFor();
    await search.fill("#after -#done");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Searching")).toMatchObject({
        query: "#after -#done",
        layout: "grid",
      }),
    );
  });

  test("Layout: Each device's choice clears the view's layout, and the device's own shows", async () => {
    await api("POST", "/api/views", { name: "Devices", query: "#devices", layout: "table" });
    const page = await app.open(1280);
    await viewsGroup(page).getByRole("link", { name: "Devices", exact: true }).click();
    await page.locator("nav[aria-label=Notes][data-layout=table]").waitFor();
    await menuOf(page, "Devices").click();
    await page.getByRole("menuitem", { name: "Layout: table" }).click();
    await page.getByRole("menuitemradio", { name: "Each device's choice" }).click();
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Devices")?.layout).toBeNull(),
    );
    // Nothing chose one for this device, so it shows the default: the list.
    await page.locator("nav[aria-label=Notes][data-layout=list]").waitFor();
  });

  test("a deleted note goes to Recently deleted, and Undo brings it back open", async () => {
    await app.api.create({ title: "Undo me", body: "kept" });
    const page = await app.open(1280);
    await openNote(page, "Undo me");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    expect(await dialog.textContent()).toContain("Recently deleted");
    await dialog.getByRole("button", { name: "Delete" }).click();
    await row(page, "Undo me").waitFor({ state: "detached" });
    await page.getByText('Deleted "Undo me"').waitFor();
    await page.getByRole("button", { name: "Undo" }).click();
    // Back open, on the canvas: the list gives way to it.
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Undo me"),
    );
  }, 20_000);

  test("Trash (/trash) shows days left and author badge, restores a note, and deletes a view forever", async () => {
    const note = await app.api.create({ title: "Restore me", body: "x" });
    await fetch(new URL(`/api/notes/${note.id}`, app.server.url), {
      method: "DELETE",
      headers: { "x-pad-author": "claude" },
    });
    const view = await api<View>("POST", "/api/views", { name: "End me", query: "#end" });
    await api("DELETE", `/api/views/${view.id}`);

    // Trash is its own page, /trash.
    const page = await app.open(320, "/trash");
    const section = page.getByRole("region", { name: /^Recently deleted/ });
    await section.getByText("Restore me").waitFor();
    await section.getByText("End me").waitFor();
    await section
      .getByText(/\d+ days? left/)
      .first()
      .waitFor();
    await section.getByText("claude", { exact: true }).waitFor();
    expect(await violations(page)).toEqual([]);

    await section.getByRole("button", { name: 'Restore "Restore me"' }).click();
    await section.getByText("Restore me").waitFor({ state: "detached" });
    expect((await app.api.get(note.id)).title).toBe("Restore me");

    await section.getByRole("button", { name: 'Delete "End me" forever' }).click();
    const dialog = page.getByRole("alertdialog");
    expect(await dialog.textContent()).toContain("stays in the server's backups until they expire");
    expect(await violations(page)).toEqual([]);
    await dialog.getByRole("button", { name: "Delete forever", exact: true }).click();
    await section.getByText("End me").waitFor({ state: "detached" });
    expect((await trash()).views.map((v) => v.name)).not.toContain("End me");
    // Its name is free again.
    expect((await api<View>("POST", "/api/views", { name: "End me", query: "#end" })).name).toBe(
      "End me",
    );
  }, 20_000);

  test("Empty trash in the header (button on desktop, menu on phone) purges all deleted items", async () => {
    const first = await app.api.create({ title: "Empty one", body: "a" });
    const second = await app.api.create({ title: "Empty two", body: "b" });
    await api("DELETE", `/api/notes/${first.id}`);
    await api("DELETE", `/api/notes/${second.id}`);

    // On a phone, Empty trash folds into the header's More actions menu.
    const phone = await app.open(320, "/trash");
    await phone.getByText("Empty one").waitFor();
    expect(await phone.getByRole("button", { name: "Empty trash" }).count()).toBe(0);
    await phone.getByRole("button", { name: "More actions" }).click();
    await phone.getByRole("menuitem", { name: "Empty trash" }).waitFor();
    await phone.keyboard.press("Escape");

    // On desktop, Empty trash sits in the header directly and confirms before purging.
    const page = await app.open(1280, "/trash");
    await page.getByText("Empty one").waitFor();
    await page.getByRole("button", { name: "Empty trash" }).click();
    const dialog = page.getByRole("alertdialog");
    expect(await dialog.textContent()).toContain("backups until they expire");
    await dialog.getByRole("button", { name: "Empty trash" }).click();
    await page.getByText("Trash is empty").waitFor();
    await eventually(async () => expect((await trash()).notes).toEqual([]));
  }, 20_000);

  test("Trash's delete-forever confirmation keeps long translated labels inside the button and dialog", async () => {
    const note = await app.api.create({ title: "Overflow check", body: "x" });
    await api("DELETE", `/api/notes/${note.id}`);

    for (const width of [320, 1280]) {
      const page = await app.open(width, "/trash");
      await page.evaluate(() => localStorage.setItem("pad-lang", "pt-BR"));
      await page.reload();
      await page.getByRole("button", { name: 'Excluir "Overflow check" permanentemente' }).click();
      const dialog = page.getByRole("alertdialog");
      await dialog.getByRole("button", { name: "Excluir permanentemente", exact: true }).waitFor();

      const fit = await dialog.evaluate((el) => {
        const dialogRect = el.getBoundingClientRect();
        return [...el.querySelectorAll("button")].map((btn) => {
          const rect = btn.getBoundingClientRect();
          return {
            text: btn.textContent?.trim(),
            overflowsButton: btn.scrollWidth > btn.clientWidth + 1,
            outsideDialog: rect.left < dialogRect.left - 1 || rect.right > dialogRect.right + 1,
          };
        });
      });
      expect(fit.every((b) => !b.overflowsButton && !b.outsideDialog)).toBe(true);
      expect(await violations(page)).toEqual([]);
      await page.context().close();
    }
  }, 20_000);

  test("a phone shows a view's menu and its dialogs within the screen", async () => {
    await api("POST", "/api/views", { name: "Phone view", query: "#phone" });
    const page = await app.open(320);
    // A phone's views are in the drawer behind ☰.
    await page.getByRole("button", { name: "Open navigation" }).click();
    await menuOf(page, "Phone view").click();
    await page.getByRole("menu").waitFor();
    expect(await violations(page)).toEqual([]);
    await page.getByRole("menuitem", { name: "Delete view…" }).click();
    await page.getByRole("alertdialog").waitFor();
    expect(await violations(page)).toEqual([]);
  }, 20_000);
});
