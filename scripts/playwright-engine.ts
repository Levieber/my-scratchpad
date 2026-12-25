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
  mainFrame: () => { _id: string; pendingDocument: () => { documentId?: string } | undefined };
  frameManager: { frameRequestedNavigation: (frame: string, load: string) => void };
};
type WebKitPage = {
  _page: EnginePage;
  handleProvisionalLoadFailed: (this: WebKitPage, event: Cancelled) => void;
};

/**
 * WebKit now and then cancels a load as it starts, before it asks the server for anything. Playwright
 * has noted that load without its id, takes the news for another's and waits on a page that never
 * comes. This gives the load its id first, so opening the page fails at once and says why.
 */
export async function hearCancelledLoads(webkit: Browser) {
  const page = await webkit.newPage();
  const { delegate, frameManager } = engineOf(page) as EnginePage;
  const engine = Object.getPrototypeOf(delegate) as WebKitPage;
  await page.close();
  const { handleProvisionalLoadFailed: hear } = engine;
  if (!hear || !frameManager.frameRequestedNavigation) throw new Error(MOVED);
  engine.handleProvisionalLoadFailed = function (event) {
    const { _page: opening } = this;
    const main = opening.mainFrame();
    if (main.pendingDocument()?.documentId === undefined)
      opening.frameManager.frameRequestedNavigation(main["_id"], event.loaderId);
    hear.call(this, event);
  };
}

/** Opens a page once more when WebKit cancelled its load, and only then. */
export async function reopenCancelled(webkit: Browser) {
  const page = await webkit.newPage();
  const pages = Object.getPrototypeOf(page) as Pick<Page, "goto">;
  await page.close();
  const { goto } = pages;
  pages.goto = async function (this: Page, ...asked) {
    try {
      return await goto.apply(this, asked);
    } catch (error) {
      if (!String(error).includes("Load request cancelled")) throw error;
      return goto.apply(this, asked);
    }
  };
}
