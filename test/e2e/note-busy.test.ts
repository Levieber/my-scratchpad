// A note being fetched is a screen that is busy, not a wrong one: with nothing on screen to keep
// (the page opened at the note's address, or from Home) the note's own frame stands in; with the
// list, or another note, on screen, that stays, dimmed, under the bar and badge of a wait.
import { expect } from "bun:test";

import { describeE2E, eventually, holdNext, row, test, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const noteRead = (id: string) => new RegExp(`/api/notes/${id}(\\?.*)?$`);
const frame = (page: Page) => page.locator("[data-slot=pad-note-loading]");
const busy = (page: Page) => page.locator("[data-slot=pad-busy]");
const bar = (page: Page) => page.locator("[data-slot=pad-busy] > [data-slot=pad-stale-bar]");
const title = (page: Page) => page.getByPlaceholder("Title");

describeE2E("a note being fetched", () => {
  const app = useApp();

  test("opened at its address, the note's own frame stands in, not the list", async () => {
    const note = await app.api.create({ title: "Deep linked", body: "x" });
    const page = await (await app.context()).newPage();
    const held = await holdNext(page, noteRead(note.id));
    await page.goto(`/notes/${note.id}`, { waitUntil: "commit" });
    await frame(page).waitFor();
    await held.started;
    expect(await page.locator("[data-slot=pad-notes-region]").count()).toBe(0);
    expect(new URL(page.url()).pathname).toBe(`/notes/${note.id}`);
    // The frame holds still where the note will be: its header, then its sheet.
    expect(await frame(page).locator("header").count()).toBe(1);

    await held.release();
    await eventually(async () => expect(await title(page).inputValue()).toBe("Deep linked"));
    await frame(page).waitFor({ state: "detached" });
  });

  test("opened from the list, the list stays, dimmed, under the bar and the badge", async () => {
    await app.api.create({ title: "Busy beside", body: "x", tags: ["busyl"] });
    const note = await app.api.create({ title: "Busy list note", body: "x", tags: ["busyl"] });
    const page = await app.open(1280, "/notes?q=%23busyl&layout=list");
    await row(page, "Busy list note").waitFor();
    const held = await holdNext(page, noteRead(note.id));
    await row(page, "Busy list note").getByRole("button").first().click();
    await held.started;

    await busy(page).and(page.locator("[aria-busy=true]")).waitFor();
    // Still the list, its rows in place and dimmed; no frame for the note yet. The dim fades in
    // via a CSS transition, so wait for its opacity to drop instead of sampling on the first frame.
    expect(await row(page, "Busy beside").isVisible()).toBe(true);
    expect(await frame(page).count()).toBe(0);
    await eventually(async () =>
      expect(
        await busy(page).evaluate((el) => Number(getComputedStyle(el.children[2]!).opacity)),
      ).toBeLessThan(1),
    );
    await eventually(async () =>
      expect(await bar(page).getAttribute("data-phase")).toBe("loading"),
    );
    const label = busy(page).locator("[data-slot=pad-stale-label]");
    await eventually(async () =>
      expect(await label.evaluate((e) => getComputedStyle(e).opacity)).toBe("1"),
    );
    // It takes no room: the bar and badge are over the canvas, not in its flow.
    expect(await busy(page).evaluate((el) => el.children[2]!.getBoundingClientRect().top)).toBe(
      await busy(page).evaluate((el) => el.getBoundingClientRect().top),
    );

    await held.release();
    await eventually(async () => expect(await title(page).inputValue()).toBe("Busy list note"));
    await eventually(async () => expect(await busy(page).getAttribute("aria-busy")).toBe("false"));
    await eventually(async () => expect(await bar(page).getAttribute("data-phase")).toBe("idle"));
  });

  test("opened from Home, there is no list to keep: the note's own frame stands in", async () => {
    const note = await app.api.create({ title: "From Home", body: "x" });
    const page = await app.open(1280, "/");
    const recent = page.getByRole("region", { name: "Recent" });
    const link = recent.getByText("From Home", { exact: true }).first();
    await link.waitFor();
    const held = await holdNext(page, noteRead(note.id));
    await link.click();
    await frame(page).waitFor();
    await held.started;
    expect(await page.locator("[data-slot=pad-notes-region]").count()).toBe(0);

    await held.release();
    await eventually(async () => expect(await title(page).inputValue()).toBe("From Home"));
    await frame(page).waitFor({ state: "detached" });
  });

  test("followed from another note, that note stays, dimmed, until the next one arrives", async () => {
    const target = await app.api.create({ title: "Link target", body: "arrived" });
    const from = await app.api.create({ title: "Link source", body: "See [[Link target]] now." });
    const page = await app.open(1280, `/notes/${from.id}`);
    await eventually(async () => expect(await title(page).inputValue()).toBe("Link source"));
    const held = await holdNext(page, noteRead(target.id));
    await page.getByRole("button", { name: "Link target", exact: true }).click();
    await held.started;

    await busy(page).and(page.locator("[aria-busy=true]")).waitFor();
    expect(await title(page).inputValue()).toBe("Link source");
    expect(await frame(page).count()).toBe(0);

    await held.release();
    await eventually(async () => expect(await title(page).inputValue()).toBe("Link target"));
    await eventually(async () => expect(await busy(page).getAttribute("aria-busy")).toBe("false"));
  });

  test("on a phone, opened at its address, the frame has no rail button", async () => {
    const note = await app.api.create({ title: "Phone frame", body: "x" });
    const page = await (await app.context(390)).newPage();
    const held = await holdNext(page, noteRead(note.id));
    await page.goto(`/notes/${note.id}`, { waitUntil: "commit" });
    await frame(page).waitFor();
    await held.started;
    expect(await frame(page).locator("header > span > span").count()).toBe(2);
    expect(await frame(page).locator("header > span > span").first().isVisible()).toBe(false);
    await held.release();
    await eventually(async () => expect(await title(page).inputValue()).toBe("Phone frame"));
  });
});
