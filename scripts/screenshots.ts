#!/usr/bin/env bun
// Screenshots of the PWA, from a scenario: notes seeded through the API on a fresh in-memory
// server, then pages opened in the system Chrome (playwright-core, as test/e2e does) and saved as
// PNGs. The README's are one scenario (readme-screenshots.ts); a pull request's are another,
// written for it and never committed (.agents/skills/capture/SKILL.md):
//
//   bun scripts/screenshots.ts <scenario.ts> <out dir>
//
// A scenario is a module whose default export is a `Scenario`. It needs no imports, so it can
// live anywhere, such as a scratch folder.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

import { signIn, signInScreen } from "@test/e2e/steps";
import {
  type Api,
  apiOn,
  ensureTestOwner,
  memoryBucket,
  TEST_OWNER,
  testServer,
} from "@test/support";
import type { Browser, BrowserContext, Page } from "playwright-core";

import type { Bucket } from "@/shared/server/bucket";

import { captureBrowsers } from "./capture-browser";

export type Shot = {
  /** The file's name, without `.png`. */
  name: string;
  /**
   * The address to open, such as `/`, `/settings` or a share link's path; a function when it is
   * known only once an earlier shot's `before` has run, read as this shot starts.
   */
  path: string | (() => string);
  /** The viewport, in CSS pixels; 1280×800 by default. */
  width?: number;
  height?: number;
  /** The device's dark theme, as the app follows it. */
  dark?: boolean;
  /** Device pixels per CSS pixel; 2 by default, sharp on a high-density screen. */
  scale?: number;
  /**
   * Draws the scrollbars, which are left out by default. For a computer's sizes: a phone draws its
   * own over the page, where they take no room.
   */
  scrollbars?: boolean;
  /** Done through the API before the page opens: revoking a link, say. */
  before?: (api: Api) => Promise<void>;
  /** Done on the page before the picture: open a note, wait for what it shows. */
  act?: (page: Page) => Promise<void>;
};

export type Scenario<S = unknown> = {
  /** Writes the notes the shots show; what it returns is handed to `shots`. `server` is where. */
  seed?: (api: Api, server: { url: URL; bucket: Bucket }) => Promise<S>;
  shots: Shot[] | ((seeded: S) => Shot[]);
  /** The server's PAD_TOKEN, for screens of signing in and of signed-in devices. */
  token?: string;
  /** Opens every shot signed in as the server's owner, for what only an account is shown. */
  signedIn?: boolean;
  /**
   * The time it is, for the server and the pages (shown in UTC): the same scenario then draws the
   * same pictures on any day, so one that changed is a screen that changed.
   */
  now?: string;
  /** Run the server in development mode (auto-enabled when any static shot path starts with `/_dev`). */
  dev?: boolean;
};

const needsDev = <S>(scenario: Scenario<S>) =>
  Boolean(scenario.dev) ||
  (Array.isArray(scenario.shots) &&
    scenario.shots.some(
      (s) => typeof s.path === "string" && (s.path === "/_dev" || s.path.startsWith("/_dev/")),
    ));

/**
 * Holds this process's clock, which the server in it reads, at `now`. It moves only by `tick`, once
 * for each call to the API, so notes keep the order they were written in.
 */
function holdClock(now: string) {
  const real = Date.now;
  let ms = Date.parse(now);
  Date.now = () => ms;
  return {
    tick: () => (ms += 10),
    release: () => {
      Date.now = real;
    },
  };
}

/** The owner's session, from the app's own sign-in, for every shot to start with. */
async function ownerSession(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    return { cookies: await context.cookies(), origins: [] };
  } finally {
    await context.close();
  }
}

/** How many pictures are taken at once: more would have each wait for the others' drawing. */
const AT_ONCE = 4;

/** How long a shot waits for what it shows, before the run stops and names it. */
const WAIT_MS = 10_000;

/** Runs `scenario` and saves each shot as `<out>/<name>.png`; answers the files written. */
export async function shoot<S>(scenario: Scenario<S>, out: string): Promise<string[]> {
  mkdirSync(out, { recursive: true });
  const chrome = captureBrowsers();
  const { now, signedIn } = scenario;
  const token = scenario.token ?? (signedIn ? "screenshots-token" : undefined);
  const clock = now === undefined ? undefined : holdClock(now);
  const { bucket } = memoryBucket();
  const server = await testServer({
    token,
    development: needsDev(scenario),
    bucket,
  });
  if (token) await ensureTestOwner(server);
  const call = apiOn(server.url, "human", token);
  const api: Api = (...args) => {
    clock?.tick();
    return call(...args);
  };
  const written: string[] = [];
  try {
    const storageState = signedIn
      ? await ownerSession(await chrome.browser(), server.url.href)
      : undefined;
    const seeded = (await scenario.seed?.(api, { url: server.url, bucket })) as S;
    const shots = typeof scenario.shots === "function" ? scenario.shots(seeded) : scenario.shots;
    // One that changes what is there, or reads what another changed, waits for those before it.
    const inOrder = clock || shots.some((shot) => shot.before || typeof shot.path === "function");
    /** Which shots wrote to each note, to name two that may run at once and edit the same one. */
    const writers = new Map<string, Set<string>>();
    const take = async (shot: Shot) => {
      await shot.before?.(api);
      let context: BrowserContext | undefined;
      try {
        const browser = await chrome.browser(shot.scrollbars);
        context = await browser.newContext({
          locale: "en-US",
          baseURL: server.url.href,
          viewport: { width: shot.width ?? 1280, height: shot.height ?? 800 },
          deviceScaleFactor: shot.scale ?? 2,
          colorScheme: shot.dark ? "dark" : "light",
          // Each shot starts from nothing: no cache, no outbox, no stored theme.
          serviceWorkers: "block",
          ...(storageState && { storageState }),
          ...(clock && { timezoneId: "UTC" }),
        });
        if (clock) await context.clock.setFixedTime(Date.now());
        const page = await context.newPage();
        page.setDefaultTimeout(WAIT_MS);
        page.on("request", (request) => {
          if (/^(GET|HEAD|OPTIONS)$/.test(request.method())) return;
          const note = /^\/api\/notes\/([^/]+)/.exec(new URL(request.url()).pathname)?.[1];
          if (note) writers.set(note, (writers.get(note) ?? new Set()).add(shot.name));
        });
        await page.goto(typeof shot.path === "function" ? shot.path() : shot.path);
        await shot.act?.(page);
        // Fonts and Base UI's transitions settle before the picture.
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        const file = resolve(out, `${shot.name}.png`);
        await page.screenshot({ path: file });
        return file;
      } catch (cause) {
        throw new Error(`The shot "${shot.name}" was not taken`, { cause });
      } finally {
        await context?.close();
      }
    };
    // Told whether or not this run's timing made them collide, so it fails on every run, not on some.
    const sharedEdit = () => {
      if (inOrder) return undefined;
      const shared = [...writers].find(([, names]) => names.size > 1);
      if (!shared) return undefined;
      const [note, names] = shared;
      // In the scenario's order, whichever of them sent its request first.
      const [first, second] = shots.filter(({ name }) => names.has(name)).map(({ name }) => name);
      return `The shots "${first}" and "${second}" both edit the note ${note}, and shots run ${AT_ONCE} at once: give each a note of its own from \`seed\``;
    };
    const waiting = [...shots.entries()];
    let failure: unknown;
    let failed = false;
    await Promise.allSettled(
      Array.from({ length: inOrder ? 1 : AT_ONCE }, async () => {
        for (let next = waiting.shift(); next && !failed; next = waiting.shift()) {
          try {
            written[next[0]] = await take(next[1]);
          } catch (cause) {
            if (!failed) {
              failed = true;
              failure = cause;
            }
          }
        }
      }),
    );
    const message = sharedEdit();
    if (message) throw new Error(message, failed ? { cause: failure } : undefined);
    if (failed) throw failure;
  } finally {
    await chrome.close();
    await server.stop();
    clock?.release();
  }
  return written;
}

if (import.meta.main) {
  const [scenario, out] = process.argv.slice(2);
  if (!scenario || !out) {
    console.error("Usage: bun scripts/screenshots.ts <scenario.ts> <out dir>");
    process.exit(2);
  }
  const loaded = (await import(resolve(scenario))) as { default: Scenario };
  for (const file of await shoot(loaded.default, out)) console.log(file);
}
