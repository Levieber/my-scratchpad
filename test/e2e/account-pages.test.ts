// The pages of Account & access: finding one, and what it is for, on a phone as on a computer.
import { expect } from "bun:test";

import { signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, eventually, test, useApp, violations } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
import type { Page } from "playwright-core";

const PAGES = [
  ["account", "Account"],
  ["account/devices", "Devices"],
  ["account/apps", "Connected apps"],
  ["account/tokens", "Access tokens"],
  ["account/files", "Files"],
  ["account/backups", "Data & backups"],
  ["account/members", "Members"],
  ["account/invites", "Invites"],
  ["account/roles", "Roles"],
] as const;

const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el?.getAttribute("aria-label") ?? el?.textContent ?? "";
  });

describeE2E("the pages of Account & access", () => {
  const app = useApp({ token: "account-pages-token" });
  const signedIn = async (width: number, height: number, path: string) => {
    const page = await app.open(width, path);
    await page.setViewportSize({ width, height });
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    return page;
  };
  const menuOf = (page: Page) => page.getByRole("button", { name: /^Page: / });
  const links = (page: Page) =>
    page.getByRole("navigation", { name: "Account & access navigation" }).getByRole("link");

  test("on a phone, what each page is for starts in the top half, and the menu opens every other", async () => {
    const page = await signedIn(320, 568, "/account");
    for (const [width, height] of [
      [320, 568],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const [, name] of PAGES) {
        await menuOf(page).click();
        await links(page).filter({ hasText: "Roles" }).waitFor();
        expect(await links(page).allInnerTexts()).toEqual(PAGES.map(([, label]) => label));
        await links(page).filter({ hasText: name }).last().click();
        await page.getByRole("button", { name: `Page: ${name}`, exact: true }).waitFor();
        await links(page).first().waitFor({ state: "detached" });
        const section = page.getByRole("main").getByRole("region").first();
        await section.waitFor();
        const top = (await section.boundingBox())!.y;
        expect([name, width, top < height / 2]).toEqual([name, width, true]);
      }
    }
    expect(await violations(page)).toEqual([]);
  }, 30_000);

  test("the menu starts at the page that is open, keeps focus, and scrolls where it is short of room", async () => {
    const page = await signedIn(568, 320, "/account/tokens");
    await menuOf(page).click();
    await eventually(async () => expect(await focusedName(page)).toBe("Access tokens"));
    await links(page).last().scrollIntoViewIfNeeded();
    const last = (await links(page).last().boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(320);
    expect(await violations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await eventually(async () => expect(await focusedName(page)).toBe("Page: Access tokens"));
    await page.keyboard.press("Enter");
    await eventually(async () => expect(await focusedName(page)).toBe("Access tokens"));
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await eventually(async () => expect(await focusedName(page)).toBe("Page: Files"));
  });

  test("on a computer the pages are beside the content, with no menu", async () => {
    const page = await signedIn(1280, 800, "/account/tokens");
    // Those of the administration come with the session.
    await links(page).filter({ hasText: "Roles" }).waitFor();
    expect(await links(page).count()).toBe(PAGES.length);
    expect(await menuOf(page).count()).toBe(0);
  });

  test("whoever comes to revoke a token finds the list first, and the form opens when asked for", async () => {
    for (const name of ["Old laptop", "Home server"])
      await app.call("POST", "/api/tokens", { name, scopes: ["notes:read:self"] });
    const page = await signedIn(320, 568, "/account/tokens");
    const region = page.getByRole("region", { name: "Access tokens" });
    const first = region.getByRole("listitem").first();
    await first.waitFor();
    expect((await first.boundingBox())!.y).toBeLessThan(568);
    expect(await region.getByRole("textbox").count()).toBe(0);

    const open = region.getByRole("button", { name: "New token" });
    await open.click();
    const name = region.getByRole("textbox", { name: "Token name" });
    await eventually(async () =>
      expect(await name.evaluate((el) => el === document.activeElement)).toBe(true),
    );
    // In sight without scrolling: Cancel is under every permission.
    const close = region.getByRole("button", { name: "Close" });
    expect((await close.boundingBox())!.y).toBeLessThan(568);
    for (const button of [close, region.getByRole("button", { name: "Cancel" })]) {
      await button.click();
      await name.waitFor({ state: "detached" });
      await eventually(async () => expect(await focusedName(page)).toBe("New token"));
      if (button === close) await open.click();
    }

    await open.click();
    await name.fill("Weekly report");
    await region.getByRole("button", { name: "Create token" }).click();
    await region.getByRole("listitem").filter({ hasText: "Weekly report" }).waitFor();
    // The secret is shown this once, so focus goes to it when the form does.
    await name.waitFor({ state: "detached" });
    expect(await focusedName(page)).toBe("Access token created");
  });

  test("a token that couldn't be made keeps the form and what was typed", async () => {
    const page = await signedIn(1280, 800, "/account/tokens");
    await page.route("**/api/tokens", (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await page.getByRole("button", { name: "New token" }).click();
    const name = page.getByRole("textbox", { name: "Token name" });
    await name.fill("Weekly report");
    await page.getByRole("button", { name: "Create token" }).click();
    const failed = page.getByRole("region", { name: "Access tokens" }).getByRole("alert");
    await failed.waitFor();
    expect(await name.inputValue()).toBe("Weekly report");
    // The failure is about that form, so it goes with it.
    await page.getByRole("button", { name: "Cancel" }).click();
    await name.waitFor({ state: "detached" });
    expect(await failed.count()).toBe(0);
  });
});
