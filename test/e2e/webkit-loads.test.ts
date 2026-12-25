// WebKit alone: a page whose load it cancels as it starts is opened again, rather than waited for
// until the test's time is over (scripts/playwright-engine.ts).
import { afterAll, describe, expect } from "bun:test";

import { engineOf } from "@scripts/playwright-engine";
import { chosen, openBrowser } from "@test/e2e/browser";
import { test } from "@test/e2e/support";
import type { Browser, Page } from "playwright-core";

type Load = { newDocumentId: string };
type WebKitPage = {
  navigateFrame?: () => Promise<Load>;
  handleProvisionalLoadFailed: (event: { loaderId: string; error: string }) => void;
};
type EnginePage = {
  delegate: WebKitPage;
  frameManager: { frameRequestedNavigation: (frame: string) => void };
};

/** The page's next load, cancelled in the order WebKit was seen to: noted, given up, never asked for. */
const cancelNext = (page: Page, error: string) => {
  const { delegate, frameManager } = engineOf(page) as EnginePage;
  const { _id: frame } = engineOf(page.mainFrame()) as { _id: string };
  const nothing = () => undefined;
  delegate.navigateFrame = () => {
    delete delegate.navigateFrame;
    frameManager.frameRequestedNavigation(frame);
    const next = { _session: { sessionId: "gone", dispose: nothing }, dispose: nothing };
    Object.assign(delegate, { _provisionalPage: next });
    setTimeout(() => delegate.handleProvisionalLoadFailed({ loaderId: "lost", error }), 20);
    return Promise.resolve({ newDocumentId: "lost" });
  };
};

describe.skipIf(chosen?.name !== "webkit")("a load WebKit gives up", () => {
  const server = Bun.serve({ port: 0, fetch: () => new Response("here") });
  let browser: Browser | undefined;
  afterAll(async () => {
    await browser?.close();
    await server.stop(true);
  });
  /** With its engine in this process, also when the other files share one. */
  const opened = async () => {
    const shared = process.env["E2E_BROWSER_WS"];
    delete process.env["E2E_BROWSER_WS"];
    try {
      return (browser ??= await openBrowser());
    } finally {
      if (shared) process.env["E2E_BROWSER_WS"] = shared;
    }
  };

  test("is asked for once more", async () => {
    const page = await (await opened()).newPage();
    cancelNext(page, "Load request cancelled");
    await page.goto(server.url.href, { timeout: 3000 });
    expect(await page.textContent("body")).toBe("here");
  });

  test("for any other reason fails, at once", async () => {
    const page = await (await opened()).newPage();
    cancelNext(page, "The certificate is invalid");
    // oxlint-disable-next-line typescript/await-thenable -- `rejects` is a promise
    await expect(page.goto(server.url.href, { timeout: 3000 })).rejects.toThrow("certificate");
  });
});
