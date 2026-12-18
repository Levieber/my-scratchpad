// An action that needs the server says it is working until the answer comes, can't be sent twice,
// and says it worked or why it didn't: here Restore in Recently deleted, a slowed, a successful
// and a failed answer, and one refused for want of a session.
import { expect } from "bun:test";

import { signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, test, useApp } from "@test/e2e/support";
import type { Page, Route } from "playwright-core";

const TOKEN = "action-progress-token";
const RESTORE = /\/api\/notes\/[^/]+\/restore$/;

/** Holds each restore until `release`, counting how many were sent. */
async function hold(page: Page) {
  const sent: Route[] = [];
  await page.route(RESTORE, (route) => void sent.push(route));
  return {
    sent,
    release: (answer: Parameters<Route["fulfill"]>[0] | null = null) =>
      Promise.all(sent.splice(0).map((r) => (answer ? r.fulfill(answer) : r.continue()))),
  };
}

const toasts = (page: Page) => page.locator("[data-sonner-toast]");

describeE2E("an action's progress and result", () => {
  const app = useApp();

  const deleted = async (title: string) => {
    const note = await app.api.create({ title, body: "x" });
    await app.call("DELETE", `/api/notes/${note.id}`);
    return note;
  };

  test("a slowed restore shows it is working, is sent once, then says it worked", async () => {
    const note = await deleted("Slow restore");
    const page = await app.open(1280, "/trash");
    const button = page.getByRole("button", { name: 'Restore "Slow restore"' });
    const held = await hold(page);
    await button.click();
    await page.locator("[data-slot=pad-button][data-pending]").waitFor();
    expect(await button.getAttribute("aria-busy")).toBe("true");
    expect(await button.locator("[data-slot=pad-spinner]").count()).toBe(1);
    // The one live region says so, and the button's name stays what it was.
    await page.locator("[data-slot=pad-action-status]").getByText("Working…").waitFor();
    // Pressed again, it sends nothing more.
    await button.click({ force: true });
    expect(
      await page.getByRole("button", { name: 'Delete "Slow restore" forever' }).isDisabled(),
    ).toBe(true);
    expect(held.sent.length).toBe(1);
    await held.release();
    await toasts(page).getByText('Restored "Slow restore"').waitFor();
    await button.waitFor({ state: "detached" });
    expect((await app.api.get(note.id)).title).toBe("Slow restore");
  });

  test("a refused restore says why, keeps the row and leaves nothing working", async () => {
    await deleted("Refused restore");
    const page = await app.open(1280, "/trash");
    const button = page.getByRole("button", { name: 'Restore "Refused restore"' });
    const held = await hold(page);
    await button.click();
    await page.locator("[data-slot=pad-button][data-pending]").waitFor();
    await held.release({
      status: 404,
      json: { error: "noteNotFound", message: "Note not found" },
    });
    await toasts(page).getByText("Note not found").waitFor();
    await page.locator("[data-slot=pad-button][data-pending]").waitFor({ state: "detached" });
    expect(await button.isEnabled()).toBe(true);
    expect(await page.locator("[data-slot=pad-action-status]").textContent()).toBe("");
  });
});

describeE2E("an action refused for want of a session", () => {
  const app = useApp({ token: TOKEN });

  test("shows the sign-in screen, no error toast, and no work left behind", async () => {
    const note = await app.api.create({ title: "Expired restore", body: "x" });
    await app.call("DELETE", `/api/notes/${note.id}`);
    const page = await app.open(1280, "/trash");
    await signIn(page, TOKEN);
    await signInScreen(page).waitFor({ state: "detached" });
    const button = page.getByRole("button", { name: 'Restore "Expired restore"' });
    await page.route(RESTORE, (route) =>
      route.fulfill({
        status: 401,
        json: { error: "unauthorized", message: "Missing or invalid bearer token or session" },
      }),
    );
    await button.click();
    await signInScreen(page).waitFor();
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
    expect(await page.locator("[data-pending]").count()).toBe(0);
    expect(await page.locator("[data-slot=pad-action-status]").textContent()).toBe("");
  });

  test("a wrong token is an error and being offline a warning", async () => {
    const page = await app.open(1280);
    await signIn(page, "wrong");
    await signInScreen(page).locator("[data-slot=pad-notice][data-tone=error]").waitFor();
    await page.context().setOffline(true);
    await signIn(page, "wrong");
    await signInScreen(page).locator("[data-slot=pad-notice][data-tone=warning]").waitFor();
  });
});

describeE2E("editing a note says how its save went", () => {
  const app = useApp();
  const status = (page: Page) => page.locator("[data-slot=pad-save-status]");

  test("a saved edit shows a success icon with its words, and an edit made offline a warning", async () => {
    const note = await app.api.create({ title: "Saved here", body: "x" });
    const page = await app.open(1280, `/?note=${note.id}`);
    const title = page.getByRole("textbox", { name: "Title" });
    await title.fill("Saved here, renamed");
    await status(page).locator("[data-tone=success]").waitFor();
    expect(await status(page).textContent()).toBe("saved");

    await page.context().setOffline(true);
    await title.fill("Renamed offline");
    await status(page).locator("[data-tone=warning]").waitFor();
    expect(await status(page).textContent()).toContain("saved on this device");
  });
});
