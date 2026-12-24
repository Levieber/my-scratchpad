// Which version is running, in a real browser: the PWA as it ships (built from this checkout, so
// it knows its commit) beside a server run from source, which says dev.
import { expect } from "bun:test";

import { buildInfo, gitHead } from "@scripts/builds";
import { describeE2E, rail, test, useApp, violations } from "@test/e2e/support";

import { DIALECT_VERSION } from "@/modules/blocks/domain/markdown";
import { ARCHIVE_VERSION } from "@/modules/data/domain/archive";
import { LAYOUTS_VERSION } from "@/modules/views/domain/layouts";
import { shortCommit } from "@/shared/domain/build";
import { RELEASE_REPO } from "@/shared/domain/release";
import { VERSION } from "@/shared/domain/version";

const head = gitHead() ?? "dev";
const short = shortCommit(head);

describeE2E("the version", () => {
  const app = useApp();

  test("the rail's footer names the commit the app was built from, linking to it", async () => {
    const page = await app.open(390);
    // A phone's rail is the drawer behind ☰.
    await page.getByRole("button", { name: "Open navigation" }).click();
    const link = rail(page)
      .locator("footer")
      .getByRole("link", { name: /^Version / });
    expect(await link.textContent()).toBe(short);
    expect(await link.getAttribute("href")).toBe(`${buildInfo({}).repo}/commit/${head}`);
    expect(await violations(page)).toEqual([]);
  }, 20_000);

  test("Settings says every version: the app's, the server's, Bun's and the formats'", async () => {
    const page = await app.open(1280, "/settings");
    const about = page.getByRole("region", { name: "About" });
    await about.getByText("dev", { exact: true }).waitFor();
    const rows = Object.fromEntries(
      await about
        .getByRole("row")
        .evaluateAll((trs) =>
          trs.map((tr) => [
            tr.querySelector("th")?.textContent ?? "",
            tr.querySelector("td")?.textContent ?? "",
          ]),
        ),
    );
    expect(rows).toMatchObject({
      App: expect.stringContaining(`v${VERSION} · ${short}`),
      Server: "dev",
      Bun: Bun.version,
      "Note format": `v${DIALECT_VERSION}`,
      "Layout options": `v${LAYOUTS_VERSION}`,
      "Export archive": `v${ARCHIVE_VERSION}`,
    });
    // The version links to its release, beside the commit it was built from.
    expect(
      await about.getByRole("link", { name: `Release v${VERSION}` }).getAttribute("href"),
    ).toBe(`https://github.com/${RELEASE_REPO}/releases/tag/v${VERSION}`);
    // A server run from source isn't another deploy: nothing to reload for.
    expect(await page.getByText(/another version/).count()).toBe(0);
  }, 20_000);

  // A busy page's frames come late. The notice once took itself away there: the dismiss sent
  // while the server's version was still unknown waits for a frame, so it landed after the toast.
  test("the notice stays on a page whose frames come late", async () => {
    const page = await (await app.context(390)).newPage();
    await page.addInitScript(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (fn) => frame(() => setTimeout(() => frame(fn), 300));
    });
    await page.route("**/api/health", (route) =>
      route.fulfill({ json: { ok: true, version: "1234abc" } }),
    );
    await page.goto("/");
    const notice = page.getByText("The server runs another version (1234abc): reload to get it.");
    await notice.waitFor();
    await page.waitForTimeout(800);
    expect(await notice.count()).toBe(1);
  });

  test("a page left open over a deploy says so in a toast, on every page, and reloads into it", async () => {
    const page = await (await app.context(390)).newPage();
    await page.route("**/api/health", (route) =>
      route.fulfill({ json: { ok: true, version: "1234abc" } }),
    );
    await page.goto("/");
    const notice = "The server runs another version (1234abc): reload to get it.";
    await page.getByText(notice).waitFor();
    // Still there on another page: the toast belongs to the app, not to one page. (On a phone it
    // can cover the drawer's links until closed, hence the keyboard.)
    await page.getByRole("button", { name: "Open navigation" }).click();
    await rail(page).getByRole("link", { name: "Settings" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Settings" }).waitFor();
    expect(await page.getByText(notice).count()).toBe(1);
    expect(await violations(page)).toEqual([]);
    await page.getByRole("button", { name: "Reload" }).click();
    await page.getByRole("heading", { name: "Settings" }).waitFor();
    // Closed, it stays closed while the server stays on that build.
    await page.getByText(notice).waitFor();
    await page.getByRole("button", { name: "Close toast" }).click();
    await page.getByText(notice).waitFor({ state: "detached" });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(500);
    expect(await page.getByText(notice).count()).toBe(0);
  }, 20_000);
});
