// The parts of Playwright the tests change, which it offers no setting for. Its engine runs in the
// process that starts the browser: a test's own, or for a shared WebKit the runner's (run-tests.ts).
import type { Browser, Page } from "playwright-core";

export const MOVED = "Playwright's insides changed: see who imports scripts/playwright-engine.ts";

type Held = { _connection: { toImpl: (held: unknown) => object } };
/** What the engine has for something a test holds. */
export const engineOf = (held: unknown) => {
  const { _connection: connection } = held as Held;
  return connection.toImpl(held);
};

type Cancelled = { loaderId: string; error: string };
type EnginePage = {
  delegate: object;
  mainFrame: () => { pendingDocument: () => { documentId?: string } | undefined };
};
type WebKitPage = {
  _page: EnginePage;
  _provisionalPage: object | null;
  handleProvisionalLoadFailed: (this: WebKitPage, event: Cancelled) => void;
};

/** A file may open more than one browser, and each finds what the first has changed. */
const changed = new WeakSet<object>();

/**
 * WebKit now and then cancels a load as it starts: the app's `cross-origin-opener-policy`
 * (src/app/server/security-headers.ts) has it change process then. Playwright has noted that load
 * without its id, takes the news for another's and waits on a page that never comes. This gives the
 * load its id first, so opening the page fails at once and says why.
 *
 * Not needed, nor is `reopenCancelled`, once Playwright's WebKit has the fix for
 * https://bugs.webkit.org/show_bug.cgi?id=325840. Until then the header stays: it protects the app.
 */
export async function hearCancelledLoads(webkit: Browser) {
  const page = await webkit.newPage();
  const { delegate, mainFrame } = engineOf(page) as EnginePage;
  const engine = Object.getPrototypeOf(delegate) as WebKitPage;
  await page.close();
  if (changed.has(engine)) return;
  const { handleProvisionalLoadFailed: hear } = engine;
  if (!hear || !mainFrame || !("_provisionalPage" in delegate)) throw new Error(MOVED);
  changed.add(engine);
  engine.handleProvisionalLoadFailed = function (event) {
    const { _page: opening, _provisionalPage: announced } = this;
    const load = opening.mainFrame().pendingDocument();
    // Only where Playwright goes on to end the load: any other is left as it was noted.
    if (announced && load && load.documentId === undefined) load.documentId = event.loaderId;
    hear.call(this, event);
  };
}

/** Opens a page once more when WebKit cancelled its load, and only then. */
export async function reopenCancelled(webkit: Browser) {
  const page = await webkit.newPage();
  const pages = Object.getPrototypeOf(page) as Pick<Page, "goto">;
  await page.close();
  if (changed.has(pages)) return;
  changed.add(pages);
  const { goto } = pages;
  pages.goto = async function (this: Page, ...asked) {
    try {
      return await goto.apply(this, asked);
    } catch (error) {
      if (!String(error).includes("Load request cancelled")) throw error;
      // Said, so a log shows it when this comes to happen often.
      console.log(`WebKit cancelled a load, opening it again: ${asked[0]}`);
      return goto.apply(this, asked);
    }
  };
}
