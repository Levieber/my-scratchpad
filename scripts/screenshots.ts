#!/usr/bin/env bun
// Screenshots of the PWA, from a scenario: notes seeded through the API on a fresh in-memory
// server, then pages opened in the system Chrome (playwright-core, as test/e2e does) and saved as
// PNGs. The README's are one scenario (readme-screenshots.ts); a pull request's are another,
// written for it and never committed (docs/screenshots.md):
//
//   bun scripts/screenshots.ts <scenario.ts> <out dir>
//
// A scenario is a module whose default export is a `Scenario`. It needs no imports, so it can
// live anywhere, such as a scratch folder.
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

import { testServer } from "@test/support";
import { type BrowserContext, chromium, type Page } from "playwright-core";

/** The API as the scenario's seed uses it: JSON in, JSON out, no token, written as `author`. */
export type Api = <T = any>(
  method: string,
  path: string,
  body?: unknown,
  author?: string,
) => Promise<T>;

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
  /** Done through the API before the page opens: revoking a link, say. */
  before?: (api: Api) => Promise<void>;
  /** Done on the page before the picture: open a note, wait for what it shows. */
  act?: (page: Page) => Promise<void>;
};

export type Scenario<S = unknown> = {
  /** Writes the notes the shots show; what it returns is handed to `shots`. */
  seed?: (api: Api) => Promise<S>;
  shots: Shot[] | ((seeded: S) => Shot[]);
};

const CANDIDATES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];

/** The system Chrome (no download), or CHROME. */
function findChrome() {
  const found = [process.env["CHROME"], ...CANDIDATES.map((name) => Bun.which(name))].find(
    (path): path is string => Boolean(path) && existsSync(path!),
  );
  if (!found) throw new Error("No Chrome found: install one, or set CHROME to its path.");
  return found;
}

/** Runs `scenario` and saves each shot as `<out>/<name>.png`; answers the files written. */
export async function shoot<S>(scenario: Scenario<S>, out: string): Promise<string[]> {
  mkdirSync(out, { recursive: true });
  const server = await testServer();
  const api: Api = async (method, path, body, author = "human") => {
    const init: RequestInit = {
      method,
      headers: { "content-type": "application/json", "x-pad-author": author },
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await fetch(new URL(path, server.url), init);
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? undefined : res.json();
  };
  const browser = await chromium.launch({ executablePath: findChrome() });
  const written: string[] = [];
  try {
    const seeded = (await scenario.seed?.(api)) as S;
    const shots = typeof scenario.shots === "function" ? scenario.shots(seeded) : scenario.shots;
    for (const shot of shots) {
      await shot.before?.(api);
      let context: BrowserContext | undefined;
      try {
        context = await browser.newContext({
          baseURL: server.url.href,
          viewport: { width: shot.width ?? 1280, height: shot.height ?? 800 },
          deviceScaleFactor: shot.scale ?? 2,
          colorScheme: shot.dark ? "dark" : "light",
          // Each shot starts from nothing: no cache, no outbox, no stored theme.
          serviceWorkers: "block",
        });
        const page = await context.newPage();
        await page.goto(typeof shot.path === "function" ? shot.path() : shot.path);
        await shot.act?.(page);
        // Fonts and Base UI's transitions settle before the picture.
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        const file = resolve(out, `${shot.name}.png`);
        await page.screenshot({ path: file });
        written.push(file);
      } finally {
        await context?.close();
      }
    }
  } finally {
    await browser.close();
    await server.stop();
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
