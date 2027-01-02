// An action that needs the server says it is working until the answer comes, can't be sent twice,
// and says it worked or why it didn't: here Restore in the trash, a slowed, a successful
// and a failed answer, and one refused for want of a session.
import { expect } from "bun:test";

import { openHistory, signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, openNote, test, useApp } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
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
    await signIn(page, TEST_OWNER.password);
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

  test("on a phone, saving never changes the footer's height or shifts what is above it", async () => {
    const note = await app.api.create({ title: "Steady note footer", body: "x" });
    const page = await app.open(320, `/?note=${note.id}`);
    await page.getByRole("tab", { name: "Write" }).click();
    const footer = page.locator("main footer");
    const sheet = page.locator("[data-slot=pad-note-sheet]");
    // Pick the tightest phone width where the full byline still fits on one line, so any
    // font hits the exact boundary where "saving…" or "saved" would wrap a non-truncating byline.
    const tightWidth = await footer.evaluate((el) => {
      const span = el.firstElementChild as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(span);
      const prev = span.style.whiteSpace;
      span.style.whiteSpace = "nowrap";
      const textWidth = range.getBoundingClientRect().width;
      span.style.whiteSpace = prev;
      const pad = parseFloat(getComputedStyle(el).paddingLeft) * 2;
      return Math.ceil(textWidth + pad + 20);
    });
    await page.setViewportSize({ width: tightWidth, height: 800 });

    const measure = async () => {
      const f = (await footer.boundingBox())!;
      const s = (await sheet.boundingBox())!;
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      return { footer: Math.round(f.height), sheetBottom: Math.round(s.y + s.height), overflow };
    };
    const idle = await measure();
    expect(idle.overflow).toBe(false);

    const { promise: release, resolve: send } = Promise.withResolvers<void>();
    await page.route(`**/api/notes/${note.id}`, async (route) => {
      if (route.request().method() !== "PATCH") {
        await route.continue();
        return;
      }
      await release;
      await route.continue();
    });

    await page.getByRole("textbox", { name: "Body" }).fill("edited on a phone");
    expect(await measure()).toEqual(idle);
    await status(page).locator("[data-tone=working]").waitFor();
    expect(await measure()).toEqual(idle);
    send();
    await status(page).locator("[data-tone=success]").waitFor();
    expect(await measure()).toEqual(idle);

    // Also check the narrowest phone width: no horizontal overflow even with the offline warning.
    await page.setViewportSize({ width: 320, height: 800 });
    await page.context().setOffline(true);
    await page.getByRole("textbox", { name: "Body" }).fill("edited offline on a phone");
    await status(page).locator("[data-tone=warning]").waitFor();
    expect((await measure()).overflow).toBe(false);
  });
});

describeE2E("a server that doesn't answer", () => {
  const app = useApp();

  test("an action that gets no answer says so, may have happened, and leaves nothing working", async () => {
    const note = await app.api.create({ title: "Slow server", body: "x" });
    await app.call("DELETE", `/api/notes/${note.id}`);
    const page = await app.open(1280, "/trash");
    const button = page.getByRole("button", { name: 'Restore "Slow server"' });
    await button.waitFor();
    // The page's timers are the test's to move: the request waits for one, not for the real 15 s.
    await page.clock.install();
    const held = await hold(page);
    // A server that answers nothing answers the read after the action no better.
    await page.route(/\/api\/(trash|notes\?)/, () => {});
    await button.click();
    await page.locator("[data-slot=pad-button][data-pending]").waitFor();
    await page.clock.fastForward(16_000);
    await toasts(page).getByText("didn’t answer in time").waitFor();
    await page.locator("[data-slot=pad-button][data-pending]").waitFor({ state: "detached" });
    expect(await button.isEnabled()).toBe(true);
    // Not a refusal and not offline: the row stays, to be looked at, and the footer says online.
    expect(await page.getByText("offline", { exact: true }).count()).toBe(0);
    await held.release();
  });
});

describeE2E("a timed out action, looked at afterwards", () => {
  const app = useApp();

  /** Clicks Restore on a note, lets the answer time out, and says what the read after it shows. */
  async function timedOut(title: string, happened: boolean) {
    const note = await app.api.create({ title, body: "x" });
    await app.call("DELETE", `/api/notes/${note.id}`);
    const page = await app.open(1280, "/trash");
    const button = page.getByRole("button", { name: `Restore "${title}"` });
    await button.waitFor();
    await page.clock.install();
    await hold(page);
    // The request never reaches the server from here: what the server did is the test's to say.
    if (happened) await app.call("POST", `/api/notes/${note.id}/restore`);
    await button.click();
    await page.locator("[data-slot=pad-button][data-pending]").waitFor();
    await page.clock.fastForward(16_000);
    return page;
  }

  test("what happened anyway is confirmed", async () => {
    const page = await timedOut("Done anyway", true);
    await toasts(page).getByText("Restored").waitFor();
    expect(await toasts(page).getByText("didn’t answer in time").count()).toBe(0);
  });

  test("what didn't happen is said not to have", async () => {
    const page = await timedOut("Not done", false);
    await toasts(page).getByText("It didn’t go through").waitFor();
    expect(await toasts(page).getByText("didn’t answer in time").count()).toBe(0);
  });
});

describeE2E("the actions that follow a note", () => {
  const app = useApp();

  test("Undo after a delete says it is working until the note is back", async () => {
    await app.api.create({ title: "Undo slowly", body: "kept" });
    const page = await app.open(1280);
    await openNote(page, "Undo slowly");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await page.getByText('Deleted "Undo slowly"').waitFor();
    const held = await hold(page);
    await page.getByRole("button", { name: "Undo" }).click();
    await toasts(page).getByText("Undoing…").waitFor();
    await held.release();
    await toasts(page).getByText("Undoing…").waitFor({ state: "detached" });
    await page.getByPlaceholder("Title").waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Undo slowly");
  }, 20_000);

  test("restoring a version waits visibly and is sent once", async () => {
    const note = await app.api.create({ title: "Versions", body: "first" });
    await app.api.update(note.id, { body: "second" }, "claude-code");
    const page = await app.open(1280);
    await openNote(page, "Versions");
    await openHistory(page);
    await page
      .getByRole("region", { name: "History" })
      .getByRole("listitem")
      .last()
      .getByRole("button")
      .click();
    const asked: Route[] = [];
    await page.route(/\/api\/notes\/[^/]+\/revisions\/\d+$/, (route) => void asked.push(route));
    const restore = page.getByRole("button", { name: "Restore this version" });
    await restore.click();
    await page.locator("[data-pending]").waitFor();
    expect(await restore.getAttribute("aria-busy")).toBe("true");
    await restore.click({ force: true });
    expect(asked).toHaveLength(1);
    await Promise.all(asked.map((r) => r.continue()));
    await page.getByPlaceholder("Title").waitFor();
    expect(await page.getByPlaceholder("Body").count()).toBeLessThanOrEqual(1);
  }, 20_000);
});

describeE2E("duplicating a view", () => {
  const app = useApp();

  test("says it is working while the server answers, then what it made", async () => {
    await app.api.saveView({ name: "Reading", query: "#reading", layout: "list" });
    const page = await app.open(1280);
    await page.getByRole("button", { name: 'Options for the view "Reading"' }).click();
    const sent: Route[] = [];
    await page.route(/\/api\/views\/[^/]+\/copy$/, (route) => void sent.push(route));
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await toasts(page).getByText('Duplicating "Reading"…').waitFor();
    await Promise.all(sent.splice(0).map((r) => r.continue()));
    await toasts(page).getByText('Duplicated as "Reading copy"').waitFor();
  });
});

describeE2E("what is on screen after the server changed elsewhere", () => {
  const app = useApp();

  test("Refresh asks again for the screen's data, saying it is working", async () => {
    const note = await app.api.create({ title: "Restored elsewhere", body: "x" });
    await app.call("DELETE", `/api/notes/${note.id}`);
    const page = await app.open(1280, "/trash");
    await page.getByRole("button", { name: 'Restore "Restored elsewhere"' }).waitFor();
    await app.call("POST", `/api/notes/${note.id}/restore`);
    await page.getByRole("button", { name: "Refresh" }).click();
    await page
      .getByRole("button", { name: 'Restore "Restored elsewhere"' })
      .waitFor({ state: "detached" });
  });

  test("on a phone, Refresh alone is a button, not a menu of one", async () => {
    const page = await app.open(390, "/agents");
    await page.getByRole("button", { name: "Refresh" }).waitFor();
    expect(await page.getByRole("button", { name: "More actions" }).count()).toBe(0);
  });

  test("an item already restored elsewhere is refused, and then no longer listed", async () => {
    const note = await app.api.create({ title: "Gone already", body: "x" });
    await app.call("DELETE", `/api/notes/${note.id}`);
    const page = await app.open(1280, "/trash");
    const button = page.getByRole("button", { name: 'Restore "Gone already"' });
    await button.waitFor();
    await app.call("POST", `/api/notes/${note.id}/restore`);
    await button.click();
    await toasts(page)
      .getByText(/not found|isn.t in/i)
      .first()
      .waitFor();
    await button.waitFor({ state: "detached" });
  });
});
