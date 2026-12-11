// #25 in a real browser: the Sections layout, a group's limit and latest, "Move to", a view's
// layout kept per device, the Space track, a board's rows by Space, and the address that opens
// all of it again.
import { expect, test } from "bun:test";

import { describeE2E, eventually, openView, useApp, violations } from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { View } from "@/shared/domain";

const shownAs = (page: Page, expected: string) =>
  page.locator(`nav[aria-label=Notes][data-layout=${expected}]`).waitFor();

const layoutPicker = (page: Page) => page.getByRole("radiogroup", { name: "Layout" });
const notes = (page: Page) => page.locator("nav[aria-label=Notes]");
const group = (page: Page, name: string) => notes(page).getByRole("region", { name, exact: true });
const param = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);

const STATUS = { by: "prefix", prefix: "status:", columns: ["todo", "doing", "done"] } as const;

describeE2E("sections, Spaces and a view's address", () => {
  const app = useApp();
  const views = async () =>
    (await (await fetch(new URL("/api/views", app.server.url))).json()) as View[];

  test("Sections: each group against its limit, the latest only, and All N opens the group as a list", async () => {
    for (const [title, status] of [
      ["Write the brief", "doing"],
      ["Book the hall", "doing"],
      ["Print the flyers", "doing"],
      ["Old launch", "done"],
      ["New launch", "done"],
    ] as const)
      await app.api.create({ title, tags: ["sec-groups", `status:${status}`] });
    await app.api.saveView({
      name: "Launch",
      query: "#sec-groups",
      layout: "sections",
      options: { groupBy: STATUS, groups: { doing: { limit: 2 }, done: { latest: 1 } } },
    });
    const page = await app.open(1280);
    await openView(page, "Launch");
    await shownAs(page, "sections");

    // Over its limit, the group says so, and still holds every note: a warning, not a block.
    const doing = group(page, "Doing");
    await doing.getByText("1 over its limit of 2").waitFor();
    expect(await doing.getByRole("listitem").count()).toBe(3);
    // An empty group isn't shown.
    expect(await group(page, "Todo").count()).toBe(0);

    // Done keeps its latest; the rest are a click away, as a list of the group alone.
    const done = group(page, "Done");
    expect(await done.getByRole("listitem").allTextContents()).toEqual([
      expect.stringContaining("New launch"),
    ]);
    const all = done.getByRole("link", { name: "All 2 in Done →" });
    // Once the list shows the view's search (it follows the box after a pause), so does the link.
    await eventually(async () => expect(await all.getAttribute("href")).toContain("sec-groups"));
    await all.click();
    await shownAs(page, "list");
    await eventually(() => expect(param(page, "q")).toBe("#sec-groups #status:done"));
    expect(param(page, "layout")).toBe("list");
    await notes(page).getByText("Old launch").waitFor();
    expect(await violations(page)).toEqual([]);
  });

  test("Sections: Move to puts a note in another group, by its tags", async () => {
    const moved = await app.api.create({ title: "Move me", tags: ["sec-move", "status:todo"] });
    await app.api.saveView({
      name: "Moves",
      query: "#sec-move",
      layout: "sections",
      options: { groupBy: STATUS },
    });
    // A phone's rail is a drawer: a link names the view.
    const page = await app.open(390, "/notes?view=Moves");
    await shownAs(page, "sections");
    await group(page, "Todo").getByRole("button", { name: 'Options for "Move me"' }).click();
    await page.getByRole("menuitem", { name: "Move to" }).click();
    await page.getByRole("menuitemradio", { name: "Done" }).click();
    await group(page, "Done").getByText("Move me").waitFor();
    await eventually(async () =>
      expect((await app.api.get(moved.id)).tags).toEqual(["sec-move", "status:done"]),
    );
  });

  test("a view's layout: this device's own pick, its dot on the view's, and back to the view's", async () => {
    await app.api.create({ title: "Device pick", tags: ["sec-device", "status:todo"] });
    await app.api.saveView({ name: "Device", query: "#sec-device", layout: "board" });
    const page = await app.open(1280);
    await openView(page, "Device");
    await shownAs(page, "board");
    await eventually(() => expect(param(page, "view")).toBe("Device"));
    expect(param(page, "q")).toBeNull();

    // The view's own layout is marked, whichever is chosen.
    const board = layoutPicker(page).getByRole("radio", { name: "Board (the view's)" });
    await board.waitFor();
    await layoutPicker(page).getByRole("radio", { name: "Sections" }).click();
    await shownAs(page, "sections");
    expect(await board.getAttribute("aria-checked")).toBe("false");

    // This device's pick changes neither the view nor another device.
    expect((await views()).find((v) => v.name === "Device")?.layout).toBe("board");
    const other = await app.open(1280);
    await openView(other, "Device");
    await shownAs(other, "board");

    // It stays this device's for the view, until the view's own is asked back.
    await page.reload();
    await shownAs(page, "sections");
    await page.getByRole("button", { name: "The view's: Board" }).click();
    await shownAs(page, "board");
    expect(await page.getByRole("button", { name: "The view's: Board" }).count()).toBe(0);
  });

  test("at 320 px a view shown another way here fits: 'The view's: …' wraps above the picker", async () => {
    await app.api.create({ title: "Narrow pick", tags: ["sec-narrow", "status:todo"] });
    await app.api.saveView({ name: "Narrow", query: "#sec-narrow", layout: "board" });
    const page = await app.open(320, "/notes?view=Narrow&layout=sections");
    await shownAs(page, "sections");
    await page.getByRole("button", { name: "The view's: Board" }).waitFor();
    expect(await violations(page)).toEqual([]);
  });

  test("Sections lists a group's notes in the view's sort, pinned first otherwise, without the group's tag", async () => {
    for (const title of ["Banana", "Apple", "Cherry"])
      await app.api.create({ title, tags: ["sec-order", "status:todo"] });
    await app.api.saveView({
      name: "Ordered",
      query: "#sec-order",
      layout: "sections",
      options: { groupBy: STATUS, sort: { by: "title", desc: false } },
    });
    const page = await app.open(1280, "/notes?view=Ordered");
    const todo = group(page, "Todo");
    await todo.getByText("Cherry").waitFor();
    const rows = todo.getByRole("listitem");
    expect((await rows.allTextContents()).map((t) => t.match(/Apple|Banana|Cherry/)?.[0])).toEqual([
      "Apple",
      "Banana",
      "Cherry",
    ]);
    expect(await todo.getByText("#status:todo").count()).toBe(0);
  });

  test("the Space track narrows to one Space, or to none, and the address keeps it", async () => {
    const launch = await app.api.create({ title: "Launch", tags: ["space"] });
    const garden = await app.api.create({ title: "Garden", tags: ["space"] });
    await app.api.create({ title: "Book the hall", tags: ["sec-space"], parent_id: launch.id });
    await app.api.create({ title: "Sow beans", tags: ["sec-space"], parent_id: garden.id });
    await app.api.create({ title: "Loose idea", tags: ["sec-space"] });
    const page = await app.open(1280, `/notes?q=${encodeURIComponent("#sec-space")}`);
    const track = page.getByRole("radiogroup", { name: "Space" });
    await track.getByRole("radio", { name: "Garden" }).click();
    await notes(page).getByText("Sow beans").waitFor();
    await eventually(async () =>
      expect(await notes(page).getByText("Book the hall").count()).toBe(0),
    );
    await eventually(() => expect(param(page, "space")).toBe(garden.id));
    // The other Spaces stay to choose from.
    await track.getByRole("radio", { name: "No space" }).click();
    await notes(page).getByText("Loose idea").waitFor();
    await eventually(async () => expect(await notes(page).getByText("Sow beans").count()).toBe(0));

    // A link opens the same search, kept to the same Space.
    const linked = await app.open(
      1280,
      `/notes?q=${encodeURIComponent("#sec-space")}&space=${launch.id}`,
    );
    await notes(linked).getByText("Book the hall").waitFor();
    expect(
      await linked
        .getByRole("radiogroup", { name: "Space" })
        .getByRole("radio", { name: "Launch" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(await notes(linked).getByText("Loose idea").count()).toBe(0);
  });

  test("the Space track is a picker past four Spaces, or past two on a phone, and never cuts a name mid-word", async () => {
    const add = async (i: number) => {
      const space = await app.api.create({
        title: `Space number ${i}, its name a long one`,
        tags: ["space"],
      });
      await app.api.create({ title: `In ${i}`, tags: ["sec-many"], parent_id: space.id });
    };
    await app.api.create({ title: "In none", tags: ["sec-many"] });
    const shownAt = async (width: number, title: string) => {
      const page = await app.open(width, `/notes?q=${encodeURIComponent("#sec-many")}`);
      await notes(page).getByText(title).waitFor();
      const track = page.getByRole("radiogroup", { name: "Space" });
      const picker = page.getByRole("button", { name: /^Space/ });
      await track.or(picker).waitFor();
      expect(await violations(page)).toEqual([]);
      if (await picker.isVisible()) return "picker";
      // Each name whole, or cut short with an ellipsis: nothing runs off the track.
      const cut = await track.evaluate((el) => {
        const { left, right } = el.getBoundingClientRect();
        return (
          el.scrollWidth > el.clientWidth ||
          right > innerWidth ||
          [...el.querySelectorAll("[role=radio]")].some((r) => {
            const box = r.getBoundingClientRect();
            return box.left < left || box.right > right || r.scrollWidth > r.clientWidth;
          })
        );
      });
      expect({ width, title, cut }).toEqual({ width, title, cut: false });
      return "track";
    };
    for (const [spaces, phone, desktop] of [
      [2, "track", "track"],
      [3, "picker", "track"],
      [4, "picker", "track"],
      [5, "picker", "picker"],
    ] as const) {
      for (let i = spaces === 2 ? 1 : spaces; i <= spaces; i++) await add(i);
      expect([
        spaces,
        await shownAt(320, `In ${spaces}`),
        await shownAt(1280, `In ${spaces}`),
      ]).toEqual([spaces, phone, desktop]);
    }
  }, 30_000);

  test("a board in rows by Space, on a wide screen while every Space shows", async () => {
    const home = await app.api.create({ title: "Home", tags: ["space"] });
    await app.api.create({
      title: "Fix the tap",
      tags: ["sec-lanes", "status:doing"],
      parent_id: home.id,
    });
    await app.api.create({ title: "Stray", tags: ["sec-lanes", "status:todo"] });
    await app.api.create({ title: "Loose end", tags: ["sec-lanes", "status:doing"] });
    await app.api.saveView({
      name: "Lanes",
      query: "#sec-lanes",
      layout: "board",
      options: {
        groupBy: STATUS,
        rowsBy: "space",
        groups: { doing: { limit: 1, latest: 1 } },
      },
    });
    const page = await app.open(1280);
    await openView(page, "Lanes");
    await shownAs(page, "board");
    const lane = notes(page).getByRole("region", { name: "Home", exact: true });
    const none = notes(page).getByRole("region", { name: "No space" });
    await none.getByRole("region", { name: "Todo" }).getByText("Stray").waitFor();

    // The columns are headed once, over the rows, and a column's rules are for all of it: its two
    // notes pass its limit of one though no Space holds two, and it shows its latest of the two.
    expect(
      await notes(page)
        .getByRole("heading", { name: /^Doing/ })
        .count(),
    ).toBe(1);
    await notes(page).getByText("1 over its limit of 1").waitFor();
    await none.getByRole("region", { name: "Doing" }).getByText("Loose end").waitFor();
    expect(await notes(page).getByText("Fix the tap").count()).toBe(0);
    await none.getByRole("link", { name: "All 2 in Doing →" }).click();
    await shownAs(page, "list");
    await notes(page).getByText("Fix the tap").waitFor();
    await page.goBack();
    await shownAs(page, "board");

    // Every note shown again, each is in its Space's row.
    await page.getByRole("button", { name: /^Columns/ }).click();
    await page.getByRole("textbox", { name: "Show the latest in Doing" }).fill("");
    await page.getByRole("button", { name: "Show", exact: true }).click();
    await lane.getByRole("region", { name: "Doing" }).getByText("Fix the tap").waitFor();

    // A phone has no room for rows of columns: one board.
    const phone = await app.open(390, "/notes?view=Lanes");
    await shownAs(phone, "board");
    await notes(phone).getByText("Fix the tap").waitFor();
    expect(await notes(phone).getByRole("region", { name: "Home", exact: true }).count()).toBe(0);
  });
});
