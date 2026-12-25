// The page of every file: what uses each, when an unused one goes, and deleting one for good.
import { expect } from "bun:test";

import { describeE2E, eventually, test, useApp } from "@test/e2e/support";
import { memoryBucket } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import type { Page } from "playwright-core";

import { notePath, PAGES } from "@/shared/domain/pages";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

describeE2E("the files page", () => {
  const { bucket, objects } = memoryBucket();
  const app = useApp({ bucket });

  const send = async (name: string, data: BodyInit = "some text") => {
    const res = await fetch(new URL(`/api/files?name=${name}`, app.server.url), {
      method: "POST",
      body: data,
    });
    return (await res.json()) as { id: string; url: string; name: string };
  };
  const rowOf = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });
  /** What is wider than its place: the page scrolls inside the window, not with it. */
  const scrollsSideways = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll("*")]
        .filter(
          (el) =>
            el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX),
        )
        .map((el) => el.outerHTML.slice(0, 120)),
    );
  const confirm = (page: Page) =>
    page.getByRole("alertdialog").getByRole("button", { name: "Delete forever" }).click();

  test("says what uses each file and what becomes of the rest, and fits a phone", async () => {
    const [used, unused, removed] = await Promise.all([
      send("lease.pdf"),
      send("a-very-long-name-of-a-scan-nobody-kept-in-any-note.pdf"),
      send("old-photo.png", new Uint8Array(PNG)),
    ]);
    const note = await app.api.create({ title: "Flat", body: `[lease](${used.url})` });
    const long_ago = "2026-01-10T00:00:00.000Z";
    await app.server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE files SET unused_at = ${long_ago}, removed_at = ${long_ago}
          WHERE id = ${removed.id}`,
      ) as Effect.Effect<unknown, unknown>,
    );
    const page = await app.open(320, PAGES.files);
    await rowOf(page, "lease.pdf").getByRole("button", { name: "Flat" }).waitFor();
    // Deleting it would leave the note with a hole.
    expect(await rowOf(page, "lease.pdf").getByText("Delete forever").count()).toBe(0);
    await page.getByRole("radio", { name: "Unused · 1" }).click();
    await eventually(async () => expect(await rowOf(page, "lease.pdf").count()).toBe(0));
    expect(await rowOf(page, unused.name).textContent()).toContain("days left");
    await page.getByRole("radio", { name: "Removed · 1" }).click();
    await rowOf(page, "old-photo").getByText("Kept for your backups until at least").waitFor();
    expect(await scrollsSideways(page)).toEqual([]);
    await page.getByRole("radio", { name: /^All/ }).click();
    await rowOf(page, "lease.pdf").getByRole("button", { name: "Flat" }).click();
    await page.waitForURL(`**${notePath(note.id)}*`);
  });

  test("a file only older versions show can be found and deleted, and the choice goes with the last", async () => {
    const [old, kept] = await Promise.all([send("draft.pdf"), send("final.pdf")]);
    const note = await app.api.create({
      title: "Contract",
      body: `[a](${old.url}) [b](${kept.url})`,
    });
    // By another author: one's own quick edits make one version, and it has no mention.
    await fetch(new URL(`/api/notes/${note.id}`, app.server.url), {
      method: "PATCH",
      headers: { "content-type": "application/json", "x-pad-author": "claude" },
      body: JSON.stringify({ body: `[b](${kept.url})` }),
    });
    const page = await app.open(320, PAGES.files);
    await page.getByRole("radio", { name: "Only in older versions · 1" }).click();
    await rowOf(page, "draft.pdf").getByText("(an older version)").waitFor();
    await eventually(async () => expect(await rowOf(page, "final.pdf").count()).toBe(0));
    expect(await scrollsSideways(page)).toEqual([]);
    // A PDF opens from its name, so this is how to keep a copy before deleting it.
    const download = page.waitForEvent("download");
    await rowOf(page, "draft.pdf").getByLabel("Download draft.pdf").click();
    expect((await download).suggestedFilename()).toBe("draft.pdf");
    await rowOf(page, "draft.pdf")
      .getByRole("button", { name: /^Delete/ })
      .click();
    await confirm(page);
    await page.getByText('Deleted "draft.pdf" forever').waitFor();
    await rowOf(page, "final.pdf").waitFor();
    expect(await page.getByRole("radio", { name: /older versions/ }).count()).toBe(0);
  });

  test("a file deleted for good leaves the server and this browser's copies", async () => {
    const image = await send("private.png", new Uint8Array(PNG));
    const note = await app.api.create({ title: "Oops", body: `![private](${image.url})` });
    // The service worker, unlike in `app.context()`, is allowed: it keeps the images it showed.
    const context = await app.browser.newContext({ baseURL: app.server.url.href, locale: "en-US" });
    try {
      const page = await context.newPage();
      await page.goto(notePath(note.id));
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
      await page.reload();
      const copies = () =>
        page.evaluate(async (url) => (await caches.match(url)) !== undefined, image.url);
      await eventually(async () => expect(await copies()).toBe(true));
      const opened = () => page.evaluate(async (url) => (await fetch(url)).status, image.url);
      expect(await opened()).toBe(200);

      await fetch(new URL(`/api/notes/${note.id}`, app.server.url), { method: "DELETE" });
      await page.goto(PAGES.files);
      const row = rowOf(page, "private.webp");
      await row.getByText("Oops (in the trash)").waitFor();
      await row.getByRole("button", { name: /^Delete/ }).click();
      await page.getByRole("alertdialog").getByText("no backup can bring it back").waitFor();
      await page.getByText("are left without it").waitFor();
      await confirm(page);
      await page.getByText('Deleted "private.webp" forever').waitFor();
      await eventually(async () => expect(await row.count()).toBe(0));
      expect([...objects.keys()].some((key) => key.endsWith(image.id))).toBe(false);
      expect([await copies(), await opened()]).toEqual([false, 404]);
    } finally {
      await context.close();
    }
  }, 40_000);

  test("a file a note came to use meanwhile is kept, and the page says why", async () => {
    const file = await send("plan.txt");
    const page = await app.open(1280, PAGES.files);
    await rowOf(page, "plan.txt").getByText("Not in any note").waitFor();
    await rowOf(page, "plan.txt")
      .getByRole("button", { name: /^Delete/ })
      .click();
    await app.api.create({ title: "Plans", body: `[plan](${file.url})` });
    await confirm(page);
    await page.getByText("A note still uses this file").waitFor();
    await rowOf(page, "plan.txt").getByRole("button", { name: "Plans" }).waitFor();
    expect((await fetch(new URL(file.url, app.server.url))).status).toBe(200);
  });
});
