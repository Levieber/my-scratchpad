// What the server says arrives late and out of order on a slow network: an answer must never put
// back something older than what is already on screen.
import { expect, test } from "bun:test";

import {
  describeE2E,
  eventually,
  holdNext,
  LIST,
  openNote,
  poll,
  row,
  settled,
  useApp,
} from "@test/e2e/support";

describeE2E("a slow network", () => {
  const app = useApp();

  test("a late list response doesn't overwrite a newer one", async () => {
    await app.api.create({ body: "alpha one" });
    await app.api.create({ body: "zeta two" });
    const page = await (await app.context()).newPage();
    // The first list (everything) is answered after the search's.
    const first = await holdNext(page);
    await page.goto("/notes");
    await first.started;
    await page.getByRole("combobox", { name: "Search" }).fill("zeta");
    await row(page, "zeta two").waitFor();

    const delivered = page.waitForResponse(
      (r) => LIST.test(r.url()) && r.request().method() === "GET",
    );
    await first.release();
    await delivered;
    await settled(page);
    expect(await row(page, "alpha one").count()).toBe(0);
    expect(await row(page, "zeta two").count()).toBe(1);
  });

  test("the open note is replaced only by a newer version", async () => {
    const note = await app.api.create({ body: "first draft" });
    const page = await app.open();
    await openNote(page, "first draft");
    await page.getByRole("tab", { name: "Write" }).click();
    const body = page.getByPlaceholder("Write anything. Markdown welcome.");
    expect(await body.inputValue()).toBe("first draft");

    // A refresh starts, and its answers (the note as it was) are slow to arrive. With the note on
    // the canvas (#113) the list isn't there to ask; the rail's pages are, a list holding it too.
    const noteUrl = new RegExp(`/api/notes/${note.id}$`);
    const anyList = /\/api\/notes\?/;
    const staleList = await holdNext(page, anyList);
    const staleNote = await holdNext(page, noteUrl);
    await poll(page);
    await Promise.all([staleList.started, staleNote.started]);

    await body.fill("second draft");
    await page.getByPlaceholder("Title").focus();
    await eventually(async () => expect((await app.api.get(note.id)).body).toBe("second draft"));
    await page.getByRole("status").filter({ hasText: "saved" }).waitFor();

    const listDone = page.waitForResponse(
      (r) => anyList.test(r.url()) && r.request().method() === "GET",
    );
    const noteDone = page.waitForResponse(
      (r) => noteUrl.test(r.url()) && r.request().method() === "GET",
    );
    await Promise.all([staleList.release(), staleNote.release(), listDone, noteDone]);
    await settled(page);
    expect(await body.inputValue()).toBe("second draft");
  });

  test("ticking a box in the Read view: the n/m counter never goes back", async () => {
    await app.api.create({ title: "Chores", body: "- [ ] dishes\n- [ ] laundry" });
    const page = await app.open();
    const counter = row(page, "Chores");
    await counter.getByText("0/2").waitFor();
    // Every value the row's details take, in order, however briefly: the row is drawn again when
    // the list comes back from the note, which takes the canvas (#113), so the page is watched.
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { seen: string[] }).seen = seen;
      const record = () => {
        const li = [...document.querySelectorAll("nav[aria-label=Notes] li")].find((el) =>
          el.querySelector("button")?.textContent?.includes("Chores"),
        );
        const text = /\d+\/\d+/.exec(li?.textContent ?? "")?.[0];
        if (text && seen.at(-1) !== text) seen.push(text);
      };
      record();
      new MutationObserver(record).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });

    // Hold a stale 0/2 list answer across the tick so it arrives only after the server has 1/2.
    const stale = await holdNext(page);
    await poll(page);
    await stale.started;

    await openNote(page, "Chores");
    const saved = page.waitForResponse(
      (r) => /\/api\/notes\//.test(r.url()) && r.request().method() === "PATCH",
    );
    await page.getByRole("checkbox", { name: "dishes" }).click();
    await saved;
    await page.getByRole("button", { name: "Back to list" }).click();
    await counter.getByText("1/2").waitFor();

    const staleDone = page.waitForResponse(
      (r) => LIST.test(r.url()) && r.request().method() === "GET",
    );
    await Promise.all([stale.release(), staleDone]);
    await settled(page);

    const freshDone = page.waitForResponse(
      (r) => LIST.test(r.url()) && r.request().method() === "GET",
    );
    await poll(page);
    await freshDone;
    await settled(page);

    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    expect(seen).toEqual(["0/2", "1/2"]);
  }, 15_000);
});
