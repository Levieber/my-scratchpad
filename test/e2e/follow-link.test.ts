// Following a [[link]] the server hasn't read in a note yet: typed a moment ago, with nothing polled
// since. It opens the note the server names, and starts one only when the server says there is none.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  failing,
  goOffline,
  openNote,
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
});
