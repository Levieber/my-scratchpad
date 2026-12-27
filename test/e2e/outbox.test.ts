// Unsent edits in a browser with several tabs, or used by several people: each reaches the server
// once, as whoever made it.
import { expect } from "bun:test";

import { signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, eventually, poll, test, useApp } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
import type { BrowserContext, Page } from "playwright-core";

import { LINK_HEADER, notePath } from "@/shared/domain/pages";

const BOB = { username: "bob", password: "a-long-enough-password" };
const RATE = [
  "```pad-input",
  'name = "rate"',
  'label = "Rate"',
  'kind = "number"',
  'value = "5"',
  "```",
].join("\n");

const rate = (page: Page) => page.getByRole("textbox", { name: "Rate" });
/**
 * Closes a tab that is offline, with what it holds unsent. `setOffline` stops at the closing, and
 * the tab runs a moment longer: online by then, it would send the edits itself. So its own `fetch`
 * fails too, for as long as it runs.
 */
const closeOffline = async (page: Page) => {
  await page.evaluate(() => {
    Object.assign(window, { fetch: () => Promise.reject(new TypeError("Failed to fetch")) });
  });
  const closed = page.waitForEvent("close");
  await page.close({ runBeforeUnload: true });
  await closed;
};
const stored = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("pad-outbox")));
const titles = (page: Page) =>
  page.evaluate(async () =>
    ((await (await fetch("/api/notes")).json()) as { title: string }[]).map((n) => n.title),
  );

describeE2E("unsent edits", () => {
  const app = useApp({ token: "correct-horse-battery-staple" });

  const revokeAll = async () => {
    for (const { id } of await app.call<{ id: string }[]>("GET", "/api/sessions"))
      await app.call("DELETE", `/api/sessions/${id}`);
  };
  const post = (path: string, body: object, headers: Record<string, string> = {}) =>
    fetch(new URL(path, app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json", origin: app.server.url.origin, ...headers },
      body: JSON.stringify(body),
    });
  let invited: Promise<void> | undefined;
  const inviteBob = () =>
    (invited ??= (async () => {
      const admin = await post("/api/session", TEST_OWNER);
      const cookie = admin.headers.getSetCookie()[0]!.split(";")[0]!;
      const invite = await post("/api/invites", { role_id: "member" }, { cookie });
      const { token } = (await invite.json()) as { token: string };
      expect((await post("/api/invites/accept", BOB, { [LINK_HEADER]: token })).status).toBe(201);
    })());
  const asOwner = async (context: BrowserContext, path: string) => {
    const page = await context.newPage();
    await page.goto(path);
    await signInScreen(page).or(page.getByRole("navigation")).first().waitFor();
    if (await signInScreen(page).isVisible()) await signIn(page, TEST_OWNER.password);
    return page;
  };
  const inNote = async (id: string, value: string) =>
    eventually(async () => expect((await app.api.get(id)).body).toContain(`value = "${value}"`));

  test("wait for the account that made them when another signs in", async () => {
    await inviteBob();
    const note = await app.api.create({ title: "The owner's", body: RATE });
    const page = await asOwner(await app.context(), `/notes?note=${note.id}`);
    await rate(page).fill("12");
    await revokeAll();
    await signInScreen(page).waitFor();
    await signIn(page, BOB.password, BOB.username);
    await signInScreen(page).waitFor({ state: "detached" });
    await page.getByText("Welcome to Scratchpad").first().waitFor();
    expect(await titles(page)).not.toContain("The owner's");
    expect(await stored(page)).toHaveLength(1);

    await page.context().clearCookies();
    await page.goto("/notes");
    await signInScreen(page).waitFor();
    await signIn(page, TEST_OWNER.password);
    await inNote(note.id, "12");
  });

  test("a tab whose account another tab changed starts over, keeping what was typed", async () => {
    await inviteBob();
    const context = await app.context();
    const note = await app.api.create({ title: "Still the owner's", body: RATE });
    const page = await asOwner(context, `/notes?note=${note.id}`);
    await rate(page).fill("21");
    const signedIn = await post("/api/session", BOB);
    const reloaded = page.waitForEvent("load");
    await context.addCookies(
      signedIn.headers.getSetCookie().map((c) => {
        const [name, value] = c.split(";")[0]!.split("=") as [string, string];
        return { name, value, url: app.server.url.origin };
      }),
    );
    await reloaded;
    await page.getByRole("navigation").first().waitFor();
    expect(await titles(page)).not.toContain("Still the owner's");
    expect(await stored(page)).toHaveLength(1);
    await context.clearCookies();
    await asOwner(context, "/notes");
    await inNote(note.id, "21");
  });

  test("of two tabs closed offline are both sent by the next one", async () => {
    const context = await app.context();
    const notes = [
      await app.api.create({ title: "One", body: RATE }),
      await app.api.create({ title: "Two", body: RATE }),
    ];
    const pages: Page[] = [];
    for (const { id } of notes) pages.push(await asOwner(context, `/notes?note=${id}`));
    for (const page of pages) await rate(page).waitFor();
    await context.setOffline(true);
    for (const [i, page] of pages.entries()) await rate(page).fill(String(30 + i));
    for (const page of pages) await closeOffline(page);
    await context.setOffline(false);
    const next = await asOwner(context, "/notes");
    await inNote(notes[0]!.id, "30");
    await inNote(notes[1]!.id, "31");
    await eventually(async () => expect(await stored(next)).toEqual([]));
  });

  /** A note edited offline in a tab since closed, in a browser that is online again. */
  const leftIn = async (value: string) => {
    const context = await app.context();
    const note = await app.api.create({ title: "Left", body: RATE });
    const page = await asOwner(context, notePath(note.id));
    await rate(page).waitFor();
    await context.setOffline(true);
    await rate(page).fill(value);
    await closeOffline(page);
    await context.setOffline(false);
    return { context, note };
  };

  test("don't stop their note from opening when they are sent while it is read", async () => {
    const { context, note } = await leftIn("41");
    const next = await context.newPage();
    // Until the app has the server's answer, not only the browser: it then forgets the edit.
    const sent = next
      .waitForResponse((r) => r.request().method() === "PATCH")
      .then(() => eventually(async () => expect(await stored(next)).toEqual([])));
    // The lists too: a note one of them names opens as it has it.
    await next.route(/\/api\/notes(\?|\/[\w-]+$)/, async (route) => {
      if (route.request().method() === "GET") await sent;
      await route.fallback();
    });
    await next.goto(notePath(note.id));
    await eventually(async () => expect(await rate(next).inputValue()).toBe("41"));
    expect(next.url()).toContain(note.id);
  });

  /** Their note open in a new tab while the closed one still holds its lock, until `letGo`. */
  const openedEarly = async (value: string) => {
    const { context, note } = await leftIn(value);
    // The lock is held from a page of this origin that isn't the app.
    const closing = await context.newPage();
    await closing.goto("/api/health");
    const [key] = await stored(closing);
    const lock = `pad-outbox:${key!.split(":")[2]}`;
    await closing.evaluate(
      (name) =>
        new Promise<void>((held) => {
          void navigator.locks.request(name, () => {
            held();
            return new Promise(() => {});
          });
        }),
      lock,
    );
    const next = await asOwner(context, notePath(note.id));
    await rate(next).waitFor();
    expect(await rate(next).inputValue()).toBe("5");
    const letGo = async () => {
      await closing.close();
      // The browser frees it a moment after the page is gone.
      await eventually(async () =>
        expect(
          await next.evaluate(async () => (await navigator.locks.query()).held!.map((l) => l.name)),
        ).not.toContain(lock),
      );
    };
    return { note, next, letGo };
  };

  test("reach their note though it opened before the closed tab let go of them", async () => {
    const { note, next, letGo } = await openedEarly("42");
    await letGo();
    await eventually(async () => expect(await rate(next).inputValue()).toBe("42"), 10_000);
    await inNote(note.id, "42");
  });

  test("don't replace what is being typed in a field of their note, and both are kept", async () => {
    const { note, next, letGo } = await openedEarly("43");
    await rate(next).fill("7");
    await letGo();
    await poll(next);
    // Long enough to take the edit over, were it not to wait.
    await next.waitForTimeout(1_000);
    expect(await rate(next).inputValue()).toBe("7");
    await rate(next).blur();
    await inNote(note.id, "7");
    await inNote(note.id, "43");
  });
});
