// A view embedded in a note (```pad-view) in a real browser: live in the Read view, by search or
// by a saved view's name, opening its notes, fitting a phone, and in every layout doing what the
// main list does.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  openNote,
  poll,
  test,
  useApp,
  violations,
} from "@test/e2e/support";

import type { View } from "@/shared/domain/domain";

const block = (lines: string) => "```pad-view\n" + lines + "\n```";

describeE2E("embedded views", () => {
  const app = useApp();

  test("shows its search's notes live, opens one, and opens as the search", async () => {
    await app.api.create({ title: "Embed one", body: "x", tags: ["embedded"] });
    await app.api.create({ title: "Embed two", body: "y", tags: ["embedded"] });
    await app.api.create({
      title: "Embed dashboard",
      body: `What is open:\n\n${block("query: #embedded\nlayout: grid")}`,
    });
    const page = await app.open();
    await openNote(page, "Embed dashboard");
    const embedded = page.getByRole("region", { name: "Embedded view: #embedded" });
    await embedded.getByRole("button", { name: "Embed one", exact: true }).waitFor();
    await embedded.getByRole("button", { name: "Embed two", exact: true }).waitFor();

    // An agent adds a note the search matches: it shows without a reload.
    await app.api.create({ title: "Embed three", body: "z", tags: ["embedded"] });
    await poll(page);
    await embedded.getByRole("button", { name: "Embed three", exact: true }).waitFor({
      timeout: 10_000,
    });

    await embedded.getByRole("button", { name: "Open as search" }).click();
    expect(await page.getByRole("combobox", { name: "Search" }).inputValue()).toBe("#embedded");
    await embedded.getByRole("button", { name: "Embed one", exact: true }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Embed one"),
    );
  }, 25_000);

  test("by a saved view's name, and as text in Write", async () => {
    await fetch(new URL("/api/views", app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Embed saved", query: "#embedsaved" }),
    });
    await app.api.create({ title: "Saved one", body: "x", tags: ["embedsaved"] });
    await app.api.create({ title: "Embed by name", body: block("view: embed SAVED") });
    await app.api.create({ title: "Embed nowhere", body: block("view: Nobody's view") });
    const page = await app.open(320);
    await openNote(page, "Embed by name");
    const embedded = page.getByRole("region", { name: "Embedded view: embed SAVED" });
    await embedded.getByRole("button", { name: /^Saved one/ }).waitFor();
    expect(await violations(page)).toEqual([]);

    await page.getByRole("tab", { name: "Write" }).click();
    expect(await page.getByRole("textbox", { name: /body/i }).inputValue()).toContain(
      "view: embed SAVED",
    );

    const other = await app.open();
    await openNote(other, "Embed nowhere");
    await other.getByText("No saved view is named “Nobody's view”.").waitFor();
  }, 25_000);

  test("an embedded board moves notes by Move to and by dragging, keeps its columns in its view, and groups as its block says", async () => {
    const moved = await app.api.create({
      title: "Embed move",
      body: "x",
      tags: ["embboard", "status:todo"],
    });
    const dragged = await app.api.create({ title: "Embed drag", body: "y", tags: ["embboard"] });
    await fetch(new URL("/api/views", app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Embedded board", query: "#embboard", layout: "board" }),
    });
    // Tagged as its views' notes are: a note isn't among its own embeds' notes.
    await app.api.create({
      title: "Embed board home",
      body: `${block("view: embedded board")}\n\n${block("query: #embboard\nlayout: board\ngroup: checklist")}`,
      tags: ["embboard"],
    });
    const page = await app.open(1280);
    await openNote(page, "Embed board home");
    const embedded = page.getByRole("region", { name: "Embedded view: embedded board" });
    const todo = embedded.getByRole("region", { name: "todo" });
    await todo.getByRole("button", { name: "Embed move", exact: true }).waitFor();
    expect(await embedded.getByRole("button", { name: "Embed board home" }).count()).toBe(0);
    // A block's own group: wins over its view's.
    const checklist = page.getByRole("region", { name: "Embedded view: #embboard" });
    await checklist.getByRole("region", { name: "No tasks" }).getByText("Embed move").waitFor();

    await todo.getByRole("button", { name: 'Options for "Embed move"' }).click();
    await page.getByRole("menuitem", { name: "Move to" }).click();
    await page.getByRole("menuitemradio", { name: "Doing" }).click();
    await eventually(async () =>
      expect((await app.api.get(moved.id)).tags).toEqual(["embboard", "status:doing"]),
    );

    await embedded
      .getByRole("button", { name: "Embed drag", exact: true })
      .dragTo(embedded.getByRole("region", { name: "done" }));
    await eventually(async () =>
      expect((await app.api.get(dragged.id)).tags).toEqual(["embboard", "status:done"]),
    );

    await embedded.locator("button[aria-haspopup]", { hasText: /^Columns/ }).click();
    await page.getByRole("radio", { name: "Tags", exact: true }).click();
    await page.getByLabel("A column per tag, in order").fill("urgent, later");
    await page.getByRole("button", { name: "Show" }).click();
    await embedded.getByRole("region", { name: "urgent" }).waitFor();
    await eventually(async () => {
      const views = (await (await fetch(new URL("/api/views", app.server.url))).json()) as View[];
      expect(views.find((v) => v.name === "Embedded board")?.options).toEqual({
        groupBy: { by: "tags", tags: ["urgent", "later"] },
      });
    });
  }, 30_000);

  test("a block's none: hides the board's leftover column and its sort: orders a table", async () => {
    await app.api.create({ title: "a embsort", body: "x", tags: ["embsort", "status:todo"] });
    await app.api.create({ title: "b embsort", body: "y", tags: ["embsort"] });
    await app.api.create({
      title: "Embed none home",
      body: `${block("query: #embsort\nlayout: board\ngroup: status\nnone: hide")}\n\n${block("query: #embsort\nlayout: table\nsort: title")}`,
    });
    const page = await app.open(1280);
    await openNote(page, "Embed none home");
    const board = page.getByRole("region", { name: "Embedded view: #embsort" }).first();
    await board.getByRole("region", { name: "Todo" }).getByText("a embsort").waitFor();
    expect(await board.getByRole("region", { name: "No status" }).count()).toBe(0);
    const table = page.getByRole("region", { name: "Embedded view: #embsort" }).nth(1);
    const titles = table.getByRole("row").locator("td:first-child");
    await eventually(async () =>
      // Newest first unless sorted: "b embsort" is newer, so this order is the block's sort.
      expect(await titles.allInnerTexts()).toEqual(["a embsort", "b embsort"]),
    );
  }, 20_000);

  test("an embedded table sorts by a header, and embedded pages open onto what is under them", async () => {
    await app.api.create({ title: "a embtable", body: "x", tags: ["embtable"] });
    await app.api.create({ title: "b embtable", body: "y", tags: ["embtable"] });
    const parent = await app.api.create({ title: "Embed parent", body: "p", tags: ["embpages"] });
    await app.api.create({ title: "Embed child", body: "c", parent_id: parent.id });
    await app.api.create({
      title: "Embed layouts home",
      body: `${block("query: #embtable\nlayout: table")}\n\n${block("query: #embpages\nlayout: pages")}`,
    });
    const page = await app.open(1280);
    await openNote(page, "Embed layouts home");

    const table = page.getByRole("region", { name: "Embedded view: #embtable" });
    const titles = table.getByRole("row").locator("td:first-child");
    await eventually(async () =>
      expect(await titles.allInnerTexts()).toEqual(["b embtable", "a embtable"]),
    );
    await table.getByRole("columnheader", { name: "Title" }).getByRole("button").click();
    await eventually(async () =>
      expect(await titles.allInnerTexts()).toEqual(["a embtable", "b embtable"]),
    );
    // A search's embed keeps its order to itself: the main list's table of that search isn't sorted.
    await page.getByRole("button", { name: "Back to list" }).click();
    await page.getByRole("combobox", { name: "Search" }).fill("#embtable");
    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Table" })
      .click();
    const header = page
      .getByRole("navigation", { name: "Notes" })
      .getByRole("columnheader", { name: "Title" });
    await header.waitFor();
    expect(await header.getAttribute("aria-sort")).toBeNull();

    const other = await app.open(1280);
    await openNote(other, "Embed layouts home");
    const pages = other.getByRole("region", { name: "Embedded view: #embpages" });
    await pages.getByRole("button", { name: /the pages under "Embed parent"/ }).click();
    await pages.getByRole("button", { name: "Embed child", exact: true }).click();
    await eventually(async () =>
      expect(await other.getByPlaceholder("Title").inputValue()).toBe("Embed child"),
    );
  }, 30_000);
});
