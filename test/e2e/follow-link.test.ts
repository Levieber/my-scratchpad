// Following a [[link]] the server hasn't read in a note yet: typed a moment ago, with nothing polled
// since. It opens the note the server names, and starts one only when the server says there is none.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  failing,
  goOffline,
  holdNext,
  openNote,
  settled,
  test,
  useApp,
} from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { Note } from "@/shared/domain/domain";

const NAMED = /\/api\/notes\/named\?/;

/** Types a link to `target` in the open note and goes to Read, where it can be followed. */
async function typeLink(page: Page, target: string) {
  await page.getByRole("tab", { name: "Write" }).click();
  await page.getByLabel("Body").fill(`See [[${target}]]`);
  await page.getByRole("tab", { name: "Read" }).click();
  return page.getByRole("button", { name: target, exact: true });
}

describeE2E("following a link typed since the last poll", () => {
  const app = useApp();

  /** A page with a new note open, whose links the server is never heard to have read. */
  const open = async (title: string) => {
    await app.api.create({ title, body: "x" });
    const page = await app.open(1280);
    await page.route(/\/api\/notes\/[^/]+\/links$/, (route) => route.fulfill({ json: [] }));
    await openNote(page, title);
    return page;
  };
  const opened = (page: Page, title: string) =>
    eventually(async () => expect(await page.getByPlaceholder("Title").inputValue()).toBe(title));
  const titled = async (title: string) => {
    const notes = (await app.call("GET", "/api/notes?limit=100")) as unknown as Note[];
    return notes.filter((n) => n.title === title).length;
  };

  test("a title no search can find opens its note, and starts no second one", async () => {
    const { id } = await app.api.create({ title: "???", body: "the one" });
    const page = await open("Links to symbols");
    await (await typeLink(page, "???")).click();
    await eventually(async () => expect(new URL(page.url()).pathname).toBe(`/notes/${id}`));
    await opened(page, "???");
    expect(await titled("???")).toBe(1);
  });

  test("a title nobody has starts that note", async () => {
    const page = await open("Links to nobody");
    await (await typeLink(page, "Brand new")).click();
    await opened(page, "Brand new");
  });

  test("offline, it opens the note this device has read", async () => {
    const { id } = await app.api.create({ title: "→", body: "read before" });
    const page = await open("Links offline");
    const link = await typeLink(page, "→");
    const back = await goOffline(page);
    await link.click();
    await eventually(async () => expect(new URL(page.url()).pathname).toBe(`/notes/${id}`));
    await back();
  });

  test("offline, a kept answer that no note has the title doesn't hide one read since", async () => {
    const { id } = await app.api.create({ title: "←", body: "read before" });
    const page = await open("Links from the cache");
    const link = await typeLink(page, "←");
    // As the service worker, which these tests run without, answers from what it kept.
    await page.route(NAMED, (route) =>
      route.fulfill({
        headers: { "x-pad-offline": "1" },
        json: { byId: null, byTitle: [], link: null },
      }),
    );
    await link.click();
    await eventually(async () => expect(new URL(page.url()).pathname).toBe(`/notes/${id}`));
  });

  test("offline, a link by id opens a note only the service worker kept", async () => {
    const page = await open("Links by id");
    // Read on another day: in no list, and the server isn't there to say what the link opens.
    const kept = await app.api.create({ title: "Kept", body: "from the cache" });
    const id = "kept-by-the-worker";
    await page.route(`**/api/notes/${id}`, (route) =>
      route.fulfill({ headers: { "x-pad-offline": "1" }, json: { ...kept, id } }),
    );
    await page.route(NAMED, (route) => route.abort());
    await (await typeLink(page, id)).click();
    await eventually(async () => expect(new URL(page.url()).pathname).toBe(`/notes/${id}`));
  });

  test("when the server fails, it says so and starts no note", async () => {
    await app.api.create({ title: "Unreachable", body: "x" });
    const page = await open("Links that fail");
    const link = await typeLink(page, "Unreachable");
    await failing(page.context(), NAMED);
    await link.click();
    await page.locator("[data-sonner-toast]").first().waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Links that fail");
  });

  for (const [what, title, exists] of [
    ["to the link's note", "Late answer", true],
    ["to start a new one", "Late nobody", false],
  ] as const)
    test(`an answer that comes after another note was opened doesn't leave it ${what}`, async () => {
      if (exists) await app.api.create({ title });
      const next = `After ${title}`;
      const { id } = await app.api.create({ title: next, body: "x" });
      const page = await open(`From ${title}`);
      const link = await typeLink(page, title);
      const held = await holdNext(page, NAMED);
      await link.click();
      await held.started;
      await openNote(page, next);
      const answered = page.waitForResponse(NAMED);
      await held.release();
      await (await answered).finished();
      // The link is no longer waited for once its answer was dealt with.
      await eventually(async () =>
        expect(await page.locator("[data-slot=pad-action-status]").textContent()).toBe(""),
      );
      await settled(page);
      await opened(page, next);
      expect(new URL(page.url()).pathname).toBe(`/notes/${id}`);
    });

  test("of two links clicked one after the other, the last is the one that opens", async () => {
    await app.api.create({ title: "Clicked first" });
    const { id } = await app.api.create({ title: "Clicked last" });
    const page = await open("Two links");
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Body").fill("[[Clicked first]] or [[Clicked last]]");
    await page.getByRole("tab", { name: "Read" }).click();
    const link = (name: string) => page.getByRole("button", { name, exact: true });
    const first = await holdNext(page, /named\?.*first/);
    const last = await holdNext(page, /named\?.*last/);
    await link("Clicked first").click();
    await first.started;
    await link("Clicked last").click();
    await last.started;
    expect(await link("Clicked first").getAttribute("aria-busy")).toBe("false");
    const answered = page.waitForResponse(/named\?.*first/);
    await first.release();
    await (await answered).finished();
    await settled(page);
    await opened(page, "Two links");
    await last.release();
    await eventually(async () => expect(new URL(page.url()).pathname).toBe(`/notes/${id}`));
    await opened(page, "Clicked last");
  });

  test("a link still waited for leaves those of the next note as they are", async () => {
    await app.api.create({ title: "Waited for" });
    await app.api.create({ title: "Followed next" });
    const from = await app.api.create({ title: "Left waiting", body: "x" });
    await app.api.create({
      title: "Same place",
      body: "See [[Followed next]]",
      parent_id: from.id,
    });
    const page = await app.open(1280);
    await page.route(/\/api\/notes\/[^/]+\/links$/, (route) => route.fulfill({ json: [] }));
    await openNote(page, "Left waiting");
    const link = await typeLink(page, "Waited for");
    const held = await holdNext(page, NAMED);
    await link.click();
    await held.started;
    // Straight from one note to the other: by way of the list, the editor is drawn anew.
    await page
      .getByRole("navigation", { name: "Subpages" })
      .getByRole("button", { name: "Same place" })
      .click();
    const next = page.getByRole("button", { name: "Followed next", exact: true });
    await next.waitFor();
    expect(await next.getAttribute("aria-busy")).toBe("false");
    await next.click();
    await opened(page, "Followed next");
    await held.release();
  });

  test("a link says it is opening while the server hasn't answered, and moves nothing", async () => {
    await app.api.create({ title: "Slow one" });
    const page = await open("Waiting for it");
    const link = await typeLink(page, "Slow one");
    const other = page.getByRole("tabpanel").getByText("See");
    const before = [await link.boundingBox(), await other.boundingBox()];
    const held = await holdNext(page, NAMED);
    let asked = 0;
    page.on("request", (r) => void (NAMED.test(r.url()) && asked++));
    await link.click();
    await held.started;
    expect(await link.getAttribute("aria-busy")).toBe("true");
    expect(await link.locator("[data-slot=pad-stale-bar]").getAttribute("data-phase")).toBe(
      "loading",
    );
    await eventually(async () =>
      expect(await page.locator("[data-slot=pad-action-status]").textContent()).toBe("Working…"),
    );
    expect([await link.boundingBox(), await other.boundingBox()]).toEqual(before);
    expect(await link.evaluate((el) => el === document.activeElement)).toBe(true);
    // `force`: a control that says it is disabled is one Playwright waits for.
    await link.click({ force: true });
    await settled(page);
    expect(asked).toBe(1);
    await held.release();
    await opened(page, "Slow one");
  });

  test("offline after a reload, what the service worker kept is enough, by title and by id", async () => {
    const symbols = await app.api.create({ title: "¿?", body: "read before" });
    const byId = await app.api.create({ title: "Read by id", body: "read before" });
    await app.api.create({ title: "Reloaded", body: "x" });
    const context = await app.browser.newContext({ baseURL: app.server.url.href, locale: "en-US" });
    context.setDefaultTimeout(10_000);
    try {
      const page = await context.newPage();
      await page.goto("/notes");
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
      // The worker answers for a page only once it is loaded under it.
      await page.reload();
      for (const title of ["¿?", "Read by id", "Reloaded"]) await openNote(page, title);
      // What it keeps is written after the page has its answer.
      await page.waitForFunction(
        async (ids) =>
          (await Promise.all(ids.map((id) => caches.match(`/api/notes/${id}`)))).every(Boolean),
        [symbols.id, byId.id],
      );
      await goOffline(page);
      await page.goto("/notes");
      for (const [target, id] of [
        ["¿?", symbols.id],
        [byId.id, byId.id],
      ] as const) {
        await openNote(page, "Reloaded");
        await (await typeLink(page, target)).click();
        await eventually(async () => expect(new URL(page.url()).pathname).toBe(`/notes/${id}`));
      }
    } finally {
      await context.close();
    }
  });
});
