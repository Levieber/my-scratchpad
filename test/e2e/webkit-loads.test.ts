// WebKit alone: a page whose load it cancels as it starts is opened again, rather than waited for
// until the test's time is over (scripts/playwright-engine.ts).
import { afterAll, describe, expect } from "bun:test";

import { engineOf } from "@scripts/playwright-engine";
import { chosen, openBrowser } from "@test/e2e/browser";
import { test } from "@test/e2e/support";
import type { Browser, Page } from "playwright-core";

type WebKitPage = {
  navigateFrame?: () => Promise<{ newDocumentId: string }>;
  handleProvisionalLoadFailed: (event: { loaderId: string; error: string }) => void;
};
type Frame = { _id: string; pendingDocument: () => { documentId?: string } | undefined };
type EnginePage = {
  delegate: WebKitPage;
  frameManager: { frameRequestedNavigation: (frame: string) => void };
};

const partsOf = (page: Page) => ({
  ...(engineOf(page) as EnginePage),
  frame: engineOf(page.mainFrame()) as Frame,
});
const nothing = () => undefined;
const announced = { _session: { sessionId: "gone", dispose: nothing }, dispose: nothing };

/**
 * Cancels the page's next `loads` in the order WebKit was seen to: noted, another page announced,
 * given up, never asked for. Answers how many there were.
 */
const cancelLoads = (page: Page, error: string, loads = 1) => {
  const { delegate, frameManager, frame } = partsOf(page);
  let asked = 0;
  delegate.navigateFrame = () => {
    const loaderId = `lost-${++asked}`;
    if (asked === loads) delete delegate.navigateFrame;
    frameManager.frameRequestedNavigation(frame["_id"]);
    Object.assign(delegate, { _provisionalPage: announced });
    setTimeout(() => {
      delegate.handleProvisionalLoadFailed({ loaderId, error });
      Object.assign(delegate, { _provisionalPage: null });
    }, 20);
    return Promise.resolve({ newDocumentId: loaderId });
  };
  return () => asked;
};

describe.skipIf(chosen?.name !== "webkit")("a load WebKit gives up", () => {
  const server = Bun.serve({ port: 0, fetch: () => new Response("here") });
  let browser: Browser | undefined;
  afterAll(async () => {
    await browser?.close();
    await server.stop(true);
  });
  /** Its engine in this process, also when the other files share one, and opened as often as in a file with two apps. */
  const opened = async () => {
    if (browser) return browser;
    const shared = process.env["E2E_BROWSER_WS"];
    delete process.env["E2E_BROWSER_WS"];
    try {
      await (await openBrowser()).close();
      return (browser = await openBrowser());
    } finally {
      if (shared) process.env["E2E_BROWSER_WS"] = shared;
    }
  };

  test("is asked for once more", async () => {
    const page = await (await opened()).newPage();
    cancelLoads(page, "Load request cancelled");
    await page.goto(server.url.href, { timeout: 3000 });
    expect(await page.textContent("body")).toBe("here");
  });

  test("for any other reason fails, at once", async () => {
    const page = await (await opened()).newPage();
    cancelLoads(page, "The certificate is invalid");
    // oxlint-disable-next-line typescript/await-thenable -- `rejects` is a promise
    await expect(page.goto(server.url.href, { timeout: 3000 })).rejects.toThrow("certificate");
  });

  test("is asked for no more than twice, however many browsers the file opened", async () => {
    const page = await (await opened()).newPage();
    const asked = cancelLoads(page, "Load request cancelled", 8);
    // oxlint-disable-next-line typescript/await-thenable -- `rejects` is a promise
    await expect(page.goto(server.url.href, { timeout: 3000 })).rejects.toThrow("cancelled");
    expect(asked()).toBe(2);
  });

  test("late, or with no other page announced, changes nothing Playwright has noted", async () => {
    const page = await (await opened()).newPage();
    await page.goto(server.url.href);
    const { delegate, frameManager, frame } = partsOf(page);
    const late = { loaderId: "late", error: "Load request cancelled" };
    delegate.handleProvisionalLoadFailed(late);
    expect(frame.pendingDocument()).toBeUndefined();
    frameManager.frameRequestedNavigation(frame["_id"]);
    delegate.handleProvisionalLoadFailed(late);
    expect(frame.pendingDocument()?.documentId).toBeUndefined();
  });
});
