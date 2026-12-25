// The browser a test file runs in, its own: one shared by files that run at once has them queue for
// its one main thread. WebKit's is shared all the same (scripts/run-tests.ts).
import { e2eBrowser } from "@scripts/e2e-browser";
import type { Browser } from "playwright-core";

export const chosen = e2eBrowser();

// Playwright's engine runs in this process, and `toImpl` is its way from what a test holds to it.
type Engine = { toImpl: (held: unknown) => object };
type Args = (...given: unknown[]) => Promise<string[]>;
type Frame = {
  retryWithProgressAndTimeouts: (progress: unknown, waits: number[], action: unknown) => unknown;
  retryWithProgressAndBackoff: (progress: unknown, action: unknown) => unknown;
};
// oxlint-disable-next-line no-underscore-dangle -- Playwright's own name for it
const engineOf = (held: unknown) => (held as { _connection: Engine })._connection;

const MOVED = "Playwright's insides changed: see test/e2e/browser.ts";
const OFF = "--disable-features=";

/** Chrome keeps a process for the address bar's suggestions beside each page; no test has a use for it. */
function withoutSuggestions(type: object) {
  const chrome = engineOf(type).toImpl(type) as { defaultArgs: Args };
  const { defaultArgs } = Object.getPrototypeOf(chrome) as { defaultArgs: Args };
  chrome.defaultArgs = async (...given) => {
    const args = await defaultArgs.apply(chrome, given);
    if (!args.some((arg) => arg.startsWith(OFF))) throw new Error(MOVED);
    // In Playwright's own list, as Chrome reads only the last one.
    return args.map((arg) => (arg.startsWith(OFF) ? `${arg},WebUIOmniboxPopup` : arg));
  };
}

/**
 * Looks for what a test waits for every 100 ms. Playwright's own pauses grow to 500 ms, and a page
 * here is ready just after the fourth look, so most openings would cost half a second of nothing.
 */
async function lookOften(browser: Browser) {
  const page = await browser.newPage();
  const frame = Object.getPrototypeOf(engineOf(page).toImpl(page.mainFrame())) as Frame;
  await page.close();
  if (!frame.retryWithProgressAndBackoff || !frame.retryWithProgressAndTimeouts)
    throw new Error(MOVED);
  frame.retryWithProgressAndBackoff = function (progress, action) {
    return this.retryWithProgressAndTimeouts(progress, [20, 50, 100], action);
  };
}

export async function openBrowser(): Promise<Browser> {
  const { name, type, options } = chosen!;
  const shared = process.env["E2E_BROWSER_WS"];
  // Its engine runs in the runner's process, out of reach of what is below.
  if (shared) return type.connect(shared);
  if (name === "chrome") withoutSuggestions(type);
  const browser = await type.launch(options);
  await lookOften(browser);
  return browser;
}
