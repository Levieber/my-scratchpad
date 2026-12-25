// The browser the e2e tests run in: the Chrome already on the machine, or, with
// E2E_BROWSER=firefox or webkit (Safari's engine), Playwright's own build of it
// (`bunx playwright-core install <name>`), as neither can drive the one a person installs.
import { existsSync } from "node:fs";

import { type BrowserType, chromium, firefox, type LaunchOptions, webkit } from "playwright-core";

import { findChrome } from "./chrome";

export type E2EBrowser = { name: string; type: BrowserType; options: LaunchOptions };

/**
 * What runs in Firefox and WebKit: where browsers differ in what a person does, such as adding
 * files, typing, going offline, signing in and moving between pages. Chrome runs every test.
 */
export const ACROSS_BROWSERS = [
  "all-files",
  "csp",
  "editor-indent",
  "editor-undo",
  "files",
  "forms",
  "navigation",
  "note-page",
  "oauth",
  "outbox",
  "session",
  "share",
  "theme",
  "transfer",
  "webkit-loads",
].map((name) => `./test/e2e/${name}.test.ts`);

const DOWNLOADED: Record<string, BrowserType> = { firefox, webkit };

/**
 * The browser `E2E_BROWSER` names, or Chrome, which is null where there is none and the tests are
 * skipped. One asked for by name and missing is an error: skipping every test would look like a pass.
 */
export function e2eBrowser(
  env: Record<string, string | undefined> = process.env,
): E2EBrowser | null {
  const name = env["E2E_BROWSER"] || "chrome";
  if (name === "chrome") {
    const executablePath = findChrome(env);
    if (!executablePath) return null;
    // Scrollbars drawn as a person sees them (test/e2e/scroll.test.ts).
    const options = { executablePath, ignoreDefaultArgs: ["--hide-scrollbars"] };
    return { name, type: chromium, options };
  }
  const type = DOWNLOADED[name];
  if (!type) throw new Error(`E2E_BROWSER is chrome, firefox or webkit, not ${name}`);
  if (!existsSync(type.executablePath()))
    throw new Error(`No ${name} here: run \`bunx playwright-core install ${name}\``);
  return { name, type, options: {} };
}
