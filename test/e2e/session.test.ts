// Signing in: the browser keeps a session cookie the page can't read, never the token itself.
import { expect } from "bun:test";

import { contrastProblems } from "@test/e2e/a11y";
import { signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, eventually, settled, test, useApp, violations } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
import type { BrowserContext, Page } from "playwright-core";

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

/** Every request to the API from here on, the ones anyone may make included. */
const asked = (from: Page | BrowserContext) => {
  const paths: string[] = [];
  from.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/")) paths.push(pathname);
  });
  return paths;
};

/** Keeps, from the first frame on, whether the sign-in screen or a loading state ever showed. */
const watchForSignIn = (context: BrowserContext) =>
  context.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector("[data-slot=pad-sign-in], #root > output"))
        sessionStorage.setItem("showed", "yes");
    }).observe(document, { childList: true, subtree: true });
  });

const showedSignIn = (page: Page) => page.evaluate(() => sessionStorage.getItem("showed"));

const cookieNames = async (context: BrowserContext) =>
  (await context.cookies()).map((c) => c.name).toSorted((a, b) => a.localeCompare(b));

const BOTH = ["pad_session", "pad_signed_in"];

/** Past a poll (app/ui/helpers/queries.ts POLL_MS). */
const PAST_A_POLL = 6_000;

describeE2E("signing in", () => {
  const app = useApp({ token: TOKEN });
  const revokeAll = async () => {
    for (const { id } of await app.call<{ id: string }[]>("GET", "/api/sessions"))
      await app.call("DELETE", `/api/sessions/${id}`);
  };
  /** A page signed in, in a context of its own, showing the app at `path`. */
  const signedIn = async (path = "/notes", width?: number) => {
    const page = await app.open(width, path);
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    return page;
  };

  test("no storage the page can read holds the token", async () => {
    const page = await signedIn();
    expect(await readable(page)).not.toContain(TOKEN);
  });

  test("signed out, the screen asks the server nothing, on any page", async () => {
    const context = await app.context();
    const page = await context.newPage();
    const paths = asked(context);
    await page.goto("/settings");
    await signInScreen(page).waitFor();
    await page.waitForTimeout(PAST_A_POLL);
    expect(paths.filter((p) => p !== "/api/auth/status")).toEqual([]);
    expect(await page.getByRole("navigation").count()).toBe(0);
    expect(new URL(page.url()).pathname).toBe("/settings");
  });

  test("the screen is a form a password manager reads, focused on the username", async () => {
    const page = await app.open();
    const userField = signInScreen(page).getByLabel("Username");
    const passField = signInScreen(page).getByLabel("Password");
    expect(await passField.getAttribute("autocomplete")).toBe("current-password");
    expect(await passField.getAttribute("type")).toBe("password");
    expect(await userField.getAttribute("autocomplete")).toBe("username");
    expect(await userField.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await page.getByRole("main").count()).toBe(1);
    expect(await page.title()).toBe("Sign in · Scratchpad");
    expect(await page.getByText(/3–32 characters/).count()).toBe(0);
    expect(await page.getByText(/10–128 characters/).count()).toBe(0);
  });

  test("the screen keeps to a phone's rules and stays centred on a large one", async () => {
    for (const width of [320, 390, 721, 1280, 2560]) {
      const page = await app.open(width);
      await signInScreen(page).waitFor();
      expect([width, await violations(page)]).toEqual([width, []]);
      // The banner is above the form on a phone and the narrower column beside it from there up.
      const form = (await signInScreen(page).boundingBox())!;
      const banner = (await page.locator("[data-slot=pad-sign-in-banner]").boundingBox())!;
      // Three tenths of the screen, and never too narrow for its lines.
      const beside = width > 720 ? Math.max(288, width * 0.3) : 0;
      const middle = beside + (width - beside) / 2;
      expect([width, Math.abs(form.x + form.width / 2 - middle) < 1]).toEqual([width, true]);
      expect([width, Math.abs(banner.width - (beside || width)) < 1]).toEqual([width, true]);
      if (!beside) expect(banner.y + banner.height).toBeLessThan(form.y);
      await page.context().close();
    }
  });

  for (const scheme of ["light", "dark"] as const)
    test(`the screen's contrast in ${scheme}, with a token refused`, async () => {
      const page = await app.open();
      await page.emulateMedia({ colorScheme: scheme });
      await signIn(page, "wrong");
      await signInScreen(page).getByRole("alert").waitFor();
      // With the pointer on the button, then away from it.
      await signInScreen(page).getByRole("button", { name: "Sign in" }).hover();
      expect(await contrastProblems(page, "text")).toEqual([]);
      await page.mouse.move(0, 0);
      for (const kind of ["text", "edges", "states", "rings"] as const)
        expect([kind, await contrastProblems(page, kind)]).toEqual([kind, []]);
    });

  test("signed in, a page loads without asking whether it is", async () => {
    const context = (await signedIn()).context();
    const page = await context.newPage();
    const paths = asked(page);
    await page.goto("/notes");
    await page.getByRole("navigation", { name: "Notes" }).first().waitFor();
    await eventually(() => expect(paths).toContain("/api/notes"));
    expect(paths).not.toContain("/api/sessions");
  });

  test("a browser with a session and no marker is asked to sign in, asking nothing", async () => {
    const context = await app.context();
    const signed = await fetch(new URL("/api/session", app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(TEST_OWNER),
    });
    const value = /pad_session=([^;]+)/.exec(signed.headers.getSetCookie().join())![1]!;
    await context.addCookies([{ name: "pad_session", value, url: app.server.url.href }]);
    const page = await context.newPage();
    const paths = asked(page);
    await page.goto("/notes");
    await signInScreen(page).waitFor();
    expect(paths.filter((p) => p !== "/api/auth/status")).toEqual([]);
  });

  test("a revoked session switches to the screen and stops the polls", async () => {
    const page = await signedIn();
    await revokeAll();
    await signInScreen(page).waitFor();
    const paths = asked(page);
    await page.waitForTimeout(PAST_A_POLL);
    expect(paths.filter((p) => p !== "/api/auth/status")).toEqual([]);
    // The marker is the app's to remove; the dead session's cookie, unreadable, stays.
    expect(await cookieNames(page.context())).toEqual(["pad_session"]);
  });

  test("after a revoked session, a reload asks nothing", async () => {
    const page = await signedIn();
    await revokeAll();
    await signInScreen(page).waitFor();
    const paths = asked(page);
    await page.reload();
    await signInScreen(page).waitFor();
    expect(paths.filter((p) => p !== "/api/auth/status")).toEqual([]);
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
    const paths = asked(page);
    await page.goto(new URL(share.path, app.server.url).href);
    await page.getByRole("link", { name: "Seen" }).first().waitFor();
    await page.waitForTimeout(1_000);
    expect(paths.filter((path) => !path.startsWith("/api/shared/"))).toEqual([]);
  });

  test("a wrong token is refused and the right one survives a reload", async () => {
    const page = await app.open();
    await signIn(page, "wrong");
    await signInScreen(page).getByRole("alert").waitFor();
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    await page.reload();
    await page.getByRole("navigation", { name: "Notes" }).first().waitFor();
    expect(await signInScreen(page).count()).toBe(0);
    const session = (await page.context().cookies()).find((c) => c.name === "pad_session");
    expect(session).toMatchObject({ httpOnly: true, sameSite: "Strict" });
  });

  test("signing this device out from Devices returns to the sign-in screen", async () => {
    const page = await signedIn("/account/devices");
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await devices.getByRole("button", { name: /^Sign out this device/ }).click();
    await signInScreen(page).waitFor();
    expect(await page.context().cookies()).toEqual([]);
  });

  test("two sign-ins from the same browser are told apart by when each was", async () => {
    const page = await signedIn("/notes", 320);
    await signedIn();
    const times = ["2026-03-02T09:30:00.000Z", "2026-03-02T18:45:00.000Z"];
    await page.route("**/api/sessions", async (route) => {
      const response = await route.fetch();
      const sessions = (await response.json()) as { created_at: string }[];
      await route.fulfill({
        response,
        json: sessions.slice(0, 2).map((s, i) => ({ ...s, current: false, created_at: times[i] })),
      });
    });
    await page.goto("/account/devices");
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await devices.getByRole("listitem").nth(1).waitFor();
    const shown = await page.evaluate(
      (all) => all.map((time) => new Date(time).toLocaleString("en")),
      times,
    );
    for (const [i, when] of shown.entries()) {
      const row = devices.getByRole("listitem").nth(i);
      expect(await row.innerText()).toContain(`Signed in ${when}`);
      // Short of room, the line breaks between the two facts and never inside one.
      const used = row.getByText(/^Last used/);
      expect(await used.evaluate((el) => el.getClientRects().length)).toBe(1);
      // A screen reader's list of buttons has no row around each to tell them apart.
      expect(await row.getByRole("button").getAttribute("aria-label")).toContain(when);
    }
  });

  test("a session revoked mid-edit keeps the edit, and signing in returns to the note", async () => {
    const note = await app.api.create({ title: "Waiting" });
    const page = await signedIn();
    await page.getByRole("button", { name: "Waiting", exact: true }).click();
    const title = page.getByRole("textbox", { name: "Title" });
    await title.waitFor();
    const address = page.url();

    await page.context().setOffline(true);
    await title.fill("Written offline");
    await revokeAll();
    await page.context().setOffline(false);

    await signInScreen(page).waitFor();
    expect(page.url()).toBe(address);
    expect((await app.api.get(note.id)).title).toBe("Waiting");
    await signIn(page, TEST_OWNER.password);
    await eventually(async () =>
      expect((await app.api.get(note.id)).title).toBe("Written offline"),
    );
    expect(await title.inputValue()).toBe("Written offline");
    expect(page.url()).toBe(address);
  });

  test("a session revoked while a note's field is being typed in keeps what was typed", async () => {
    // The field saves on being left, which unmounting the app never tells it.
    const body = [
      "```pad-input",
      'name = "rate"',
      'label = "Rate"',
      'kind = "number"',
      'value = "5"',
      "```",
    ].join("\n");
    const note = await app.api.create({ title: "Budget", body });
    const page = await signedIn(`/notes?note=${note.id}`);
    const field = page.getByRole("textbox", { name: "Rate" });
    await field.fill("12");
    await revokeAll();
    await signInScreen(page).waitFor();
    await signIn(page, TEST_OWNER.password);
    await eventually(async () =>
      expect((await app.api.get(note.id)).body).toContain('value = "12"'),
    );
  });

  for (const [leaving, leave] of [
    ["reloading the page", (page: Page) => page.reload()],
    ["going Back", (page: Page) => page.goBack()],
  ] as const)
    test(`${leaving} while a note's field is being typed in keeps what was typed`, async () => {
      const body = [
        "```pad-input",
        'name = "rate"',
        'label = "Rate"',
        'kind = "number"',
        'value = "5"',
        "```",
      ];
      const note = await app.api.create({ title: `Kept on ${leaving}`, body: body.join("\n") });
      const page = await signedIn();
      await page.getByRole("button", { name: note.title, exact: true }).click();
      const field = page.getByRole("textbox", { name: "Rate" });
      await field.fill("12");
      // A hidden page doesn't poll its outbox, so what arrives was sent on leaving (or, after a
      // reload, by the next visit).
      await page.evaluate(() => Object.defineProperty(document, "hidden", { get: () => true }));
      await leave(page);
      await eventually(async () =>
        expect((await app.api.get(note.id)).body).toContain('value = "12"'),
      );
    });

  test("a refusal that arrives after signing in again leaves the new session", async () => {
    const page = await signedIn();
    // From now until armed nothing is sent. Then a list of notes goes first, so it is refused
    // before anything else brings up the screen, and hears of it only when released.
    await page.evaluate(() => {
      const real = window.fetch.bind(window);
      const armed = Promise.withResolvers<void>();
      const sent = Promise.withResolvers<void>();
      const late = Promise.withResolvers<void>();
      let first = true;
      const seen = { waiting: false, arm: armed.resolve, release: late.resolve };
      Object.assign(window, { seen });
      window.fetch = (async (input: string, init?: RequestInit) => {
        const list = input.startsWith("/api/notes");
        if (list) seen.waiting = true;
        await armed.promise;
        if (!list || !first) {
          await sent.promise;
          return real(input, init);
        }
        first = false;
        const refusal = await real(input, init);
        sent.resolve();
        await late.promise;
        return refusal;
      }) as typeof fetch;
    });
    await eventually(
      async () => expect(await page.evaluate("window.seen.waiting")).toBe(true),
      PAST_A_POLL,
    );
    await revokeAll();
    await page.evaluate("window.seen.arm()");
    await signInScreen(page).waitFor();
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    await page.evaluate("window.seen.release()");
    await page.waitForTimeout(PAST_A_POLL);
    expect(await signInScreen(page).count()).toBe(0);
    expect(await cookieNames(page.context())).toEqual(BOTH);
  });

  test("a refusal another tab hears late leaves it, and the new session, signed in", async () => {
    const context = await app.context();
    const stale = await context.newPage();
    await stale.goto("/notes");
    await signInScreen(stale).waitFor();
    await signIn(stale, TEST_OWNER.password);
    await signInScreen(stale).waitFor({ state: "detached" });
    // One list of notes is refused and heard of only when released; nothing else leaves this tab
    // meanwhile, so it doesn't learn the session ended.
    await stale.evaluate(() => {
      const real = window.fetch.bind(window);
      const armed = Promise.withResolvers<void>();
      const late = Promise.withResolvers<void>();
      let first = true;
      const seen = { waiting: false, refused: false, arm: armed.resolve, release: late.resolve };
      Object.assign(window, { seen });
      window.fetch = (async (input: string, init?: RequestInit) => {
        if (!input.startsWith("/api/notes") || !first) {
          await late.promise;
          return real(input, init);
        }
        seen.waiting = true;
        await armed.promise;
        first = false;
        const refusal = await real(input, init);
        seen.refused = true;
        await late.promise;
        return refusal;
      }) as typeof fetch;
    });
    const told = (what: string) => async () =>
      expect(await stale.evaluate(`window.seen.${what}`)).toBe(true);
    await eventually(told("waiting"), PAST_A_POLL);
    await revokeAll();
    await stale.evaluate("window.seen.arm()");
    await eventually(told("refused"));
    const other = await context.newPage();
    await other.goto("/notes");
    await signInScreen(other).waitFor();
    await signIn(other, TEST_OWNER.password);
    await signInScreen(other).waitFor({ state: "detached" });
    await stale.evaluate("window.seen.release()");
    await stale.waitForTimeout(PAST_A_POLL);
    expect(await signInScreen(stale).count()).toBe(0);
    expect(await cookieNames(context)).toEqual(BOTH);
  });

  test("signing in again shows nothing read before the session ended", async () => {
    const note = await app.api.create({ title: "Read before the end", body: "" });
    const page = await signedIn();
    await page.getByRole("button", { name: note.title, exact: true }).waitFor();
    await page.context().clearCookies();
    await signInScreen(page).waitFor();
    // Its title changes meanwhile, and the lists asked for after signing in are slow to answer.
    await app.api.update(note.id, { title: "Renamed since" });
    await page.evaluate(() => {
      const real = window.fetch.bind(window);
      const held = Promise.withResolvers<void>();
      Object.assign(window, { seen: { release: held.resolve } });
      window.fetch = (async (input: string, init?: RequestInit) => {
        if (input.startsWith("/api/notes")) await held.promise;
        return real(input, init);
      }) as typeof fetch;
    });
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    await page
      .getByRole("navigation", { name: "Notes" })
      .or(page.locator("main"))
      .first()
      .waitFor();
    expect(await page.getByText("Read before the end").count()).toBe(0);
    await page.evaluate("window.seen.release()");
    await page.getByRole("button", { name: "Renamed since", exact: true }).waitFor();
  });

  test("going Back at the sign-in screen opens what the address then names", async () => {
    await app.api.create({ title: "Left behind" });
    const page = await signedIn();
    await page.getByRole("button", { name: "Left behind", exact: true }).click();
    const title = page.getByRole("textbox", { name: "Title" });
    await title.waitFor();
    await revokeAll();
    await signInScreen(page).waitFor();
    await page.goBack();
    await signIn(page, TEST_OWNER.password);
    await page.getByRole("button", { name: "Left behind", exact: true }).waitFor();
    await settled(page);
    expect(new URL(page.url()).pathname).toBe("/notes");
    expect(await title.count()).toBe(0);
  });

  test("an address opened signed out is the one loaded on signing in", async () => {
    const note = await app.api.create({ title: "Linked to" });
    const page = await app.open(1280, `/notes?note=${note.id}`);
    await signIn(page, TEST_OWNER.password);
    const title = page.getByRole("textbox", { name: "Title" });
    await eventually(async () => expect(await title.inputValue()).toBe("Linked to"));
    expect(new URL(page.url()).pathname).toBe(`/notes/${note.id}`);
  });

  test("a waiting tab opens its page once another signs in, asking nothing before", async () => {
    const context = await app.context();
    const waiting = await context.newPage();
    const paths = asked(waiting);
    await waiting.goto("/trash");
    await signInScreen(waiting).waitFor();
    const other = await context.newPage();
    await other.goto("/notes");
    await signInScreen(other).waitFor();
    expect(paths.filter((p) => p !== "/api/auth/status")).toEqual([]);
    await signIn(other, TEST_OWNER.password);
    await waiting.getByRole("heading", { level: 1, name: "Trash" }).waitFor();
    expect(paths).not.toContain("/api/sessions");
    expect(new URL(waiting.url()).pathname).toBe("/trash");
  });
});

describeE2E("a server that asks for no token", () => {
  const app = useApp();

  test("never asks who is signed in, in the app or its Settings", async () => {
    const context = await app.context();
    await watchForSignIn(context);
    const page = await context.newPage();
    const paths = asked(page);
    await page.goto("/settings");
    await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
    await page.waitForTimeout(PAST_A_POLL);
    expect(paths).not.toContain("/api/sessions");
    expect(await showedSignIn(page)).toBe(null);
  });
});
