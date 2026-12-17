// Signing in: the browser keeps a session cookie the page can't read, never the token itself.
import { expect, test } from "bun:test";

import { describeE2E, eventually, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const TOKEN = "correct-horse-battery-staple";

/** Everything a script on the page can read from the browser's storage. */
const readable = (page: Page) =>
  page.evaluate(async () => {
    const found: unknown[] = [
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      document.cookie,
    ];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((done) => {
        const open = indexedDB.open(name!);
        open.onsuccess = () => done(open.result);
      });
      for (const store of db.objectStoreNames)
        found.push(
          await new Promise((done) => {
            const all = db.transaction(store).objectStore(store).getAll();
            all.onsuccess = () => done(all.result);
          }),
        );
      db.close();
    }
    return JSON.stringify(found);
  });

/** The requests from here on that only a signed-in browser may make. */
const authenticated = (page: Page) => {
  const paths: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/") && !["/api/health", "/api/session"].includes(pathname))
      paths.push(pathname);
  });
  return paths;
};

const dialog = (page: Page) => page.getByRole("dialog", { name: "Access token" });

async function signIn(page: Page, token: string) {
  await dialog(page).getByLabel("Access token").fill(token);
  await dialog(page).getByRole("button", { name: "Sign in" }).click();
}

describeE2E("signing in", () => {
  const app = useApp({ token: TOKEN });

  test("no storage the page can read holds the token", async () => {
    const page = await app.open();
    await signIn(page, TOKEN);
    await dialog(page).waitFor({ state: "hidden" });
    expect(await readable(page)).not.toContain(TOKEN);
  });

  test("signed out, the page asks only whether it is signed in, once", async () => {
    const context = await app.context();
    const page = await context.newPage();
    const asked = authenticated(page);
    await page.goto("/notes");
    await dialog(page).waitFor();
    // Past a poll (lib/queries.ts POLL_MS).
    await page.waitForTimeout(6_000);
    expect(asked).toEqual(["/api/sessions"]);
  });

  test("a revoked session stops the polls until the page signs in again", async () => {
    const page = await app.open();
    await signIn(page, TOKEN);
    await dialog(page).waitFor({ state: "hidden" });
    for (const { id } of await app.call<{ id: string }[]>("GET", "/api/sessions"))
      await app.call("DELETE", `/api/sessions/${id}`);
    await dialog(page).waitFor();
    const asked = authenticated(page);
    await page.waitForTimeout(6_000);
    expect(asked).toEqual([]);
  });

  test("a shared page asks for nothing but what was shared", async () => {
    const note = await app.api.create({ title: "Seen", body: "x", tags: ["seen"] });
    const views = ["list", "grid", "table", "board"]
      .map((layout) => `\`\`\`pad-view\nquery = "#seen"\nlayout = "${layout}"\n\`\`\``)
      .join("\n\n");
    const host = await app.api.create({ title: "Public", body: views });
    await app.api.share(note.id);
    const { share } = await app.api.share(host.id);
    const page = await (await app.context()).newPage();
    const asked = authenticated(page);
    await page.goto(new URL(share.path, app.server.url).href);
    await page.getByRole("link", { name: "Seen" }).first().waitFor();
    await page.waitForTimeout(1_000);
    expect(asked.filter((path) => !path.startsWith("/api/shared/"))).toEqual([]);
  });

  test("a wrong token is refused and the right one survives a reload", async () => {
    const page = await app.open();
    await signIn(page, "wrong");
    await dialog(page).getByRole("alert").waitFor();
    await signIn(page, TOKEN);
    await dialog(page).waitFor({ state: "hidden" });
    await page.reload();
    await page.getByRole("navigation", { name: "Notes" }).first().waitFor();
    expect(await dialog(page).isVisible()).toBe(false);
    const [cookie] = await page.context().cookies();
    expect(cookie).toMatchObject({ name: "pad_session", httpOnly: true, sameSite: "Strict" });
  });

  test("a token left by an earlier build is cleared, and sign-in is asked", async () => {
    const context = await app.context();
    await context.addInitScript((token) => localStorage.setItem("pad-token", token), TOKEN);
    const page = await context.newPage();
    await page.goto("/notes");
    await dialog(page).waitFor();
    expect(await page.evaluate(() => localStorage.getItem("pad-token"))).toBe(null);
  });

  test("signing this device out from Settings returns to the sign-in screen", async () => {
    const page = await app.open(1280, "/settings");
    await signIn(page, TOKEN);
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await devices.getByRole("button", { name: /^Sign out this device/ }).click();
    await dialog(page).waitFor();
    expect(await page.context().cookies()).toEqual([]);
  });

  test("a session revoked elsewhere gets the sign-in screen, and edits wait for it", async () => {
    const note = await app.api.create({ title: "Waiting" });
    const page = await (await app.context()).newPage();
    await page.goto("/notes");
    await signIn(page, TOKEN);
    await page.getByRole("button", { name: "Waiting", exact: true }).click();
    const title = page.getByRole("textbox", { name: "Title" });
    await title.waitFor();

    await page.context().setOffline(true);
    await title.fill("Written offline");
    for (const { id } of await app.call<{ id: string }[]>("GET", "/api/sessions"))
      await app.call("DELETE", `/api/sessions/${id}`);
    await page.context().setOffline(false);

    await dialog(page).waitFor();
    expect((await app.api.get(note.id)).title).toBe("Waiting");
    await signIn(page, TOKEN);
    await eventually(async () =>
      expect((await app.api.get(note.id)).title).toBe("Written offline"),
    );
  });
});
