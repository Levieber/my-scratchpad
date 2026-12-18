// An open note is the path of the address (`/notes/<id>`), and what the list shows (view, search,
// layout, Space, sort) stays a query beside it. A link, a reload, Back and the service worker all
// reopen the same note; the older form with the note in the query is rewritten to this one.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, test, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const at = (page: Page) => new URL(page.url());
const title = (page: Page) => page.getByPlaceholder("Title");

describeE2E("a note's address", () => {
  const app = useApp();

  test("opening a note puts its id in the path and keeps the list's layout in the query; Back returns to the list", async () => {
    const note = await app.api.create({ title: "Address note", body: "x", tags: ["addr"] });
    const page = await app.open(1280, "/notes?q=%23addr&layout=grid");
    await openNote(page, "Address note");
    await eventually(() => expect(at(page).pathname).toBe(`/notes/${note.id}`));
    expect(at(page).searchParams.get("note")).toBeNull();
    expect(at(page).searchParams.get("q")).toBe("#addr");
    expect(at(page).searchParams.get("layout")).toBe("grid");

    await page.goBack();
    await eventually(() => expect(at(page).pathname).toBe("/notes"));
    expect(at(page).searchParams.get("layout")).toBe("grid");
    await page
      .getByRole("button", { name: /^Address note/ })
      .first()
      .waitFor();
  });

  test("a link opened elsewhere, and a reload, show the same note", async () => {
    const note = await app.api.create({ title: "Linked by address", body: "kept" });
    const page = await app.open(1280, `/notes/${note.id}?layout=list`);
    await eventually(async () => expect(await title(page).inputValue()).toBe("Linked by address"));
    await page.reload();
    await eventually(async () => expect(await title(page).inputValue()).toBe("Linked by address"));
    expect(at(page).pathname).toBe(`/notes/${note.id}`);
    expect(at(page).searchParams.get("layout")).toBe("list");
  });

  test("a note's address works on a phone too", async () => {
    const note = await app.api.create({ title: "Phone address", body: "x" });
    const page = await app.open(390, `/notes/${note.id}`);
    await eventually(async () => expect(await title(page).inputValue()).toBe("Phone address"));
    await page.getByRole("button", { name: "Back to list" }).click();
    await eventually(() => expect(at(page).pathname).toBe("/notes"));
  });

  for (const [form, make, layout] of [
    ["/?note=…", (id: string) => `/?note=${id}`, "list"],
    ["/notes?note=…", (id: string) => `/notes?note=${id}`, "list"],
    ["/notes?note=…&layout=board", (id: string) => `/notes?note=${id}&layout=board`, "board"],
  ] as const)
    test(`an older link, ${form}, is rewritten to the note's address, in place`, async () => {
      const note = await app.api.create({ title: "Older link", body: "x" });
      const context = await app.context();
      // What a page's history holds after it opens on an address, to compare with.
      const control = await context.newPage();
      await control.goto("/notes");
      const before = await control.evaluate(() => history.length);

      const page = await context.newPage();
      await page.goto(make(note.id));
      await eventually(async () => expect(await title(page).inputValue()).toBe("Older link"));
      // The note is the path; the layout it opened in (the app's, or the link's) stays a query.
      await eventually(() => expect(at(page).pathname).toBe(`/notes/${note.id}`));
      expect(at(page).searchParams.get("note")).toBeNull();
      expect(at(page).searchParams.get("layout")).toBe(layout);
      // Replaced, not pushed: Back leaves the app rather than returning to the old form.
      expect(await page.evaluate(() => history.length)).toBe(before);
    });

  test("an id that names no note says so, and the address goes back to the list", async () => {
    const page = await app.open(1280, "/notes/no-such-note");
    await page.locator("[data-slot=pad-missing-note]").waitFor();
    await eventually(() => expect(at(page).pathname).toBe("/notes"));
  });

  test("a note's address answers a path the app doesn't know with the app's own not-found page", async () => {
    const page = await app.open(1280, "/notes/a/b");
    await page.getByRole("heading", { name: /doesn.t exist|not found/i }).waitFor();
  });

  test("reopened offline, the address shows the note the device last read", async () => {
    const note = await app.api.create({ title: "Offline address", body: "cached" });
    // The service worker, unlike `app.context()`, is allowed.
    const context = await app.browser.newContext({
      baseURL: app.server.url.href,
      viewport: { width: 1280, height: 800 },
      locale: "en-US",
    });
    try {
      const page = await context.newPage();
      await page.goto(`/notes/${note.id}`);
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
      // A navigation the worker handles keeps the page for offline.
      await page.reload();
      await eventually(async () => expect(await title(page).inputValue()).toBe("Offline address"));
      await context.setOffline(true);
      await page.goto(`/notes/${note.id}`);
      await eventually(async () => expect(await title(page).inputValue()).toBe("Offline address"));
      expect(at(page).pathname).toBe(`/notes/${note.id}`);
    } finally {
      await context.setOffline(false);
      await context.close();
    }
  }, 40_000);
});
