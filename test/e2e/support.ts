// The PWA in a real browser: playwright-core drives the Chrome already on this machine (no browser
// download), against the real server on a fresh in-memory database. What a fake DOM can't show is
// tested here: beforeunload, going offline, real layout. Without a Chrome these tests are skipped,
// not failed, so `bun test` stays usable anywhere; set CHROME to a Chrome's path to run them.
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  setDefaultTimeout,
  test as bunTest,
} from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildInfo, web } from "@scripts/builds";
import { chosen, openBrowser } from "@test/e2e/browser";
import { failureContext } from "@test/e2e/failure-context";
import { noteOpened, rail } from "@test/e2e/steps";
import { type Api, apiOn, ensureTestOwner, type TestServer, testServer } from "@test/support";
import type { Browser, BrowserContext, Page, Route } from "playwright-core";

import type { NewView, Note, NoteInput, ShareResult, View } from "@/shared/domain/domain";
import type { Bucket } from "@/shared/server/bucket";

if (!chosen)
  console.warn(
    "test/e2e: no Chrome found (set CHROME to its path); the browser tests are skipped.",
  );

/** `describe`, or `describe.skip` when there is no Chrome to run it in. */
export const describeE2E = chosen ? describe : describe.skip;

// What a failing test is described from: each file runs in a worker of its own, so these are its.
const watched: { browser: Browser; logs: TestServer["logs"] }[] = [];

/** Has a failing `test` describe this browser's pages; `useApp` does it for its own. */
export const watch = (browser: Browser, logs: TestServer["logs"] = []) =>
  void watched.push({ browser, logs });

const describeFailure = async (name: string) =>
  console.log(
    await failureContext(
      name,
      watched.map((w) => w.browser),
      watched.flatMap((w) => w.logs),
    ),
  );

/**
 * bun's `test`, for the browser tests: one that fails says where its pages were and what went
 * wrong in them (failure-context.ts), which bun's hooks can't, not knowing whether a test failed.
 * One about to time out is described while it still runs, as bun abandons it then.
 */
export function test(name: string, body: () => unknown, timeout?: number) {
  bunTest(
    name,
    async () => {
      let described: Promise<void> | undefined;
      const tell = () => (described ??= describeFailure(name).catch(console.error));
      const late = setTimeout(() => void tell(), (timeout ?? 20_000) - 2_000);
      try {
        await body();
      } catch (e) {
        await tell();
        throw e;
      } finally {
        clearTimeout(late);
      }
    },
    timeout,
  );
}

/**
 * `test`, in these browsers only and skipped in another: for what Playwright does in Chrome alone,
 * or what a browser does its own way. The reason goes beside its use.
 */
export const testIn = (...names: ("chrome" | "firefox" | "webkit")[]): typeof test =>
  names.some((name) => name === chosen?.name) ? test : bunTest.skip;

export type App = {
  server: TestServer;
  browser: Browser;
  /** A browser context of its own (its own localStorage, so its own outbox) at `width` px. */
  context: (width?: number, locale?: string) => Promise<BrowserContext>;
  /** A page on the app, loaded and showing its list. */
  open: (width?: number, path?: string) => Promise<Page>;
  /** Any request to the API, by an agent unless it names its author. */
  call: Api;
  /** The API as an agent uses it, beside the browser. */
  api: {
    create: (input: NoteInput, author?: string) => Promise<Note>;
    /** A note for each of `titles`, each under the one before; answers the last. */
    chain: (titles: [string, ...string[]]) => Promise<Note>;
    /** A change by `author`: saves by one author close together fold into one revision. */
    update: (id: string, patch: NoteInput, author?: string) => Promise<Note>;
    get: (id: string) => Promise<Note>;
    append: (id: string, text: string) => Promise<Note>;
    saveView: (view: NewView) => Promise<View>;
    /** Shares the note by link (its embeds left out). */
    share: (id: string) => Promise<ShareResult>;
  };
};

let sharedPrebuilt: Promise<string> | undefined;
const defaultPrebuilt = () =>
  (sharedPrebuilt ??= (async () => {
    // Reused across `--parallel` workers when `scripts/run-tests.ts` builds the PWA once up front.
    const existing = process.env["E2E_PREBUILT_DIR"];
    if (existing) return existing;
    const dir = mkdtempSync(join(tmpdir(), "pad-e2e-web-"));
    process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
    // The checkout's commit, whatever the shell names (a Railway shell's, PAD_COMMIT).
    const build = await Bun.build(web(dir, buildInfo({})));
    if (!build.success) throw new AggregateError(build.logs, "the PWA didn't build");
    return dir;
  })());

/**
 * Popups open at their full size, with no zoom or slide in. A test presses a button within
 * milliseconds of its popup showing, as no person does: on a busy machine the press landed at the
 * animation's first frame and the release after it, when the button had moved from under the
 * pointer, so there was no click. Playwright waits for a button to hold still, which an animation
 * yet to start does.
 */
const openWhole = () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    "[data-open] { animation-duration: 0s !important; animation-delay: 0s !important; }",
  );
  document.adoptedStyleSheets.push(sheet);
};

/**
 * One server and one browser for the file; each test opens the contexts it needs. `prebuilt`
 * builds the PWA as it ships and says where, for a server that serves that build.
 */
export function useApp({
  prebuilt,
  token,
  bucket,
}: { prebuilt?: () => Promise<string>; token?: string; bucket?: Bucket } = {}): App {
  const app = {} as App;
  const contexts: BrowserContext[] = [];
  // Every browser test outlives a step's timeout (context.setDefaultTimeout below): under bun's
  // 5 s default, a cold first page load fails the test, and bun kills the browser with it,
  // failing every test after it in the file. A test that needs longer still says so.
  setDefaultTimeout(20_000);

  beforeAll(async () => {
    app.server = await testServer({
      token,
      prebuilt: await (prebuilt ?? defaultPrebuilt)(),
      ...(bucket && { bucket }),
    });
    if (token) await ensureTestOwner(app.server);
    app.browser = await openBrowser();
    watch(app.browser, app.server.logs);
  }, 30_000);
  afterEach(async () => {
    await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => {})));
  });
  afterAll(async () => {
    await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => {})));
    await app.browser?.close();
    await app.server?.stop();
  });

  app.call = (...args) => apiOn(app.server.url, "agent", token)(...args);
  const { call } = app;
  app.api = {
    create: (input, author) => call("POST", "/api/notes", input, author),
    chain: async ([top, ...under]) => {
      let last = await app.api.create({ title: top });
      for (const title of under) last = await app.api.create({ title, parent_id: last.id });
      return last;
    },
    update: (id, patch, author) => call("PATCH", `/api/notes/${id}`, patch, author),
    get: (id) => call("GET", `/api/notes/${id}`),
    append: (id, text) => call("POST", `/api/notes/${id}/append`, { text }),
    saveView: (view) => call("POST", "/api/views", view),
    share: (id) => call("POST", `/api/notes/${id}/share`, { embeds: false }),
  };

  app.context = async (width = 1280, locale = "en-US") => {
    const context = await app.browser.newContext({
      baseURL: app.server.url.href,
      viewport: { width, height: 800 },
      // The service worker caches the app and the API; these tests are about the app itself.
      serviceWorkers: "block",
      // The app follows the browser's language: the same on every machine.
      locale,
    });
    // Under every test's timeout (20 s, setDefaultTimeout above): a step that can't happen fails
    // naming its locator, and the browser stays up for the next test, instead of bun killing it
    // with the test and failing every test after it in the file.
    context.setDefaultTimeout(10_000);
    await context.addInitScript(openWhole);
    // Every step replayable in `playwright show-trace`, kept only for a test that fails.
    if (process.env["E2E_TRACE"]) await context.tracing.start({ snapshots: true });
    contexts.push(context);
    return context;
  };
  app.open = async (width, path = "/notes") => {
    const page = await (await app.context(width)).newPage();
    await page.goto(path);
    await page
      .getByRole("navigation", { name: "Notes" })
      .or(page.locator("main"))
      .first()
      .waitFor();
    return page;
  };
  return app;
}

/**
 * The list's requests (`GET /api/notes?…`): not a single note's, nor the pages under a page (the
 * rail's tree asks for the notes at the top, `?parent=none`).
 */
export const LIST = /\/api\/notes\?(?!.*parent=)/;

/**
 * Holds the next response to a GET matching `url` (the list's, by default): the server answers at
 * once (so it is what the server had then), and the page receives it only when `release` is
 * called. Later requests go through.
 */
export async function holdNext(page: Page, url: RegExp = LIST) {
  let held: (() => Promise<void>) | null = null;
  let arrived!: () => void;
  const started = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  let taken = false;
  const handler = async (route: Route) => {
    if (taken || route.request().method() !== "GET") {
      await route.fallback();
      return;
    }
    taken = true;
    const response = await route.fetch();
    held = () => route.fulfill({ response });
    arrived();
  };
  await page.route(url, handler);
  return {
    started,
    release: async () => {
      await started;
      await held!();
      await page.unroute(url, handler);
    },
  };
}

/**
 * Makes the reads `only` matches (all but the session's and the health's, by default) answer 500;
 * the returned function lets them through again.
 */
export async function failing(context: BrowserContext, only = /\/api\/(?!(session|health)\b)/) {
  const handler = (route: Route) =>
    route.request().method() === "GET" && only.test(route.request().url())
      ? route.fulfill({ status: 500, json: { error: "internal", message: "boom" } })
      : route.fallback().catch(() => {});
  await context.route("**/api/**", handler);
  return () => context.unroute("**/api/**", handler);
}

/**
 * Cuts the connection after loading every lazy chunk the page prefetches, since `useApp` blocks
 * the service worker that caches them in real use. Returns a function that brings the connection
 * back.
 */
export async function goOffline(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll<HTMLLinkElement>("link[rel=prefetch]")]
        .map((link) => link.href)
        .filter((href) => href.endsWith(".js"))
        .map((href) => import(href)),
    ),
  );
  await page.context().setOffline(true);
  return () => page.context().setOffline(false);
}

/** What the poll does every 5 s, now: the app refreshes when the page becomes visible (the real event bubbles, and Query listens on window). */
export const poll = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));

/** The note's row in the list: the one its title opens, not one naming it as its page. */
export const row = (page: Page, title: string) =>
  page
    .getByRole("navigation", { name: "Notes" })
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: title, exact: true }) });

/**
 * Opens the note from its row in the list. A note takes the whole canvas, so with one open
 * the list is first brought back.
 */
export async function openNote(page: Page, title: string) {
  const back = page.getByRole("button", { name: "Back to list" });
  if (await back.isVisible()) await back.click();
  await row(page, title).getByRole("button").first().click();
  // A caller that opens another next looks for this button, which shows once the note has.
  await noteOpened(page);
}

/** Waits two animation frames so any queued state/query updates have painted. */
export const settled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((r) => {
        requestAnimationFrame(() => requestAnimationFrame(() => r()));
      }),
  );

/** Waits until `check` passes, retrying for up to `timeout` ms. */
export async function eventually<T>(check: () => Promise<T> | T, timeout = 5_000): Promise<T> {
  const until = Date.now() + timeout;
  for (;;) {
    try {
      return await check();
    } catch (e) {
      if (Date.now() > until) throw e;
      await Bun.sleep(25);
    }
  }
}

/** Every element scrolling vertically right now (the page itself included), as `tag[aria-label]` with its box and its scrollbar's width. */
export const scrollers = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("*")]
      .filter((el) => {
        if (el.scrollHeight <= el.clientHeight + 1) return false;
        return (
          el === document.scrollingElement || /auto|scroll/.test(getComputedStyle(el).overflowY)
        );
      })
      .map((el) => {
        const { left, right } = el.getBoundingClientRect();
        // Named by its label, else by its design-layer part (`div.pad-page-body`).
        const label = el.getAttribute("aria-label");
        const slot = el.getAttribute("data-slot");
        return {
          name: `${el.tagName.toLowerCase()}${label ? `[${label}]` : slot ? `.${slot}` : ""}`,
          left: Math.round(left),
          right: Math.round(right),
          scrollbar: el.offsetWidth - el.clientWidth,
        };
      }),
  );

// What a pointer or a finger aims at. An inline link in a sentence would be exempt (WCAG 2.5.8);
// the app has none.
const TARGETS =
  "button, a[href], input, textarea, select, [role=button], [role=link], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=radio], [role=checkbox], [role=switch], [role=tab], [role=option]";

/** Whatever on the page breaks a phone's rules (sideways scroll, small targets, small fields), as readable lines; empty when it all holds. */
export const violations = (page: Page) =>
  page.evaluate((targets) => {
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth)
      found.push(`scrolls sideways: ${root.scrollWidth} > ${root.clientWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>(targets)) {
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      // Base UI's checkbox mirrors its state into a hidden native input (1 px, aria-hidden, out
      // of the tab order) for forms; nobody aims at it, nor at what is inert.
      if (el.closest("[aria-hidden=true], [inert]")) continue;
      const box = el.getBoundingClientRect();
      const name = `${el.tagName.toLowerCase()} "${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30) ?? ""}"`;
      if (box.width < 24 || box.height < 24)
        found.push(`${name} is ${Math.round(box.width)}x${Math.round(box.height)}`);
      if (el.matches("input, textarea, select")) {
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (size < 16) found.push(`${name} has a ${size}px font`);
      }
    }
    return found;
  }, TARGETS);

/** The page's header: a note's, or any other page's. */
export const pageHeader = (page: Page) =>
  page.locator("[data-slot=pad-note-header], [data-slot=pad-page-header]");

/**
 * What breaks the page's header (a note's, or any other page's), as readable lines; empty when it
 * holds: controls, crumbs or a title that overlap or run past its sides (the shell clips them, so
 * nothing scrolls sideways for `violations` to see), and a title squeezed under `minTitle` px. A
 * heading is squeezed only when cut short (a short one is as narrow as its text); a title's field
 * is whatever it holds.
 */
export const headerProblems = (page: Page, { minTitle = 150 } = {}) =>
  pageHeader(page).evaluate(
    (root, { targets, min }) => {
      const found: string[] = [];
      const parts = [...root.querySelectorAll<HTMLElement>(`${targets}, h1, nav svg`)]
        .filter((el) => el.checkVisibility({ visibilityProperty: true }))
        .map((el) => ({
          el,
          box: el.getBoundingClientRect(),
          name: el.matches("svg")
            ? "a crumb's chevron"
            : `${el.tagName.toLowerCase()} "${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30) ?? ""}"`,
        }));
      const sides = root.getBoundingClientRect();
      const left = Math.max(sides.left, 0);
      const right = Math.min(sides.right, document.documentElement.clientWidth);
      for (const { el, box, name } of parts) {
        // A pixel of rounding is not past the side.
        if (box.left < left - 1 || box.right > right + 1)
          found.push(`${name} runs past the header's side`);
        const cut = el.tagName === "INPUT" || el.scrollWidth > el.clientWidth;
        if (el.matches("h1, input") && cut && box.width < min)
          found.push(`${name} is squeezed to ${Math.round(box.width)} px`);
      }
      for (const [i, a] of parts.entries())
        for (const b of parts.slice(i + 1)) {
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
          const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
          // A pixel of rounding, or of a ring, is not one thing over another.
          if (x > 1 && y > 1) found.push(`${a.name} overlaps ${b.name}`);
        }
      return found;
    },
    { targets: TARGETS, min: minTitle },
  );

/** The focused element's accessible name, and the section of the list it is in. */
export const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return {
      name: el?.getAttribute("aria-label") ?? el?.innerText ?? "",
      // Named by its label, or by its heading (a PageSection's).
      section: (() => {
        const s = el?.closest("section");
        const by = s?.getAttribute("aria-labelledby");
        return (
          s?.getAttribute("aria-label") ?? (by && document.getElementById(by)?.textContent) ?? null
        );
      })(),
    };
  });

export { rail };

/** The rail's saved views, "All notes" first. */
export const railViews = (page: Page) => rail(page).getByRole("group", { name: "Views" });

/** Opens the saved view `name` from the rail. */
export const openView = (page: Page, name: string) =>
  railViews(page).getByRole("link", { name, exact: true }).click();

/**
 * Starts saving the search in force as a view, from the notes' header: its Save view button on a
 * wide screen, an item of its More actions menu on a phone. The dialog is then open.
 */
export async function saveViewDialog(page: Page) {
  const button = page.getByRole("button", { name: "Save view" });
  if (await button.isVisible()) await button.click();
  else {
    await page.locator("main").getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Save view" }).click();
  }
  await page.getByRole("dialog", { name: "Save this search" }).waitFor();
}

/** Saves the search in force as the view `name`. */
export async function saveView(page: Page, name: string) {
  await saveViewDialog(page);
  await page.getByRole("textbox", { name: "View name" }).fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}
