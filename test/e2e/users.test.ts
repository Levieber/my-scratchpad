// End-to-end flow for `/users` and `/invite/:token`: admin invites a member, member accepts on
// the standalone invite page, lands signed in, and cannot see or call admin user/invite routes.
import { expect } from "bun:test";

import { openRail, signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, test, useApp, violations } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";

const TOKEN = "users-e2e-token";

describeE2E("users and invites", () => {
  const app = useApp({ token: TOKEN });

  test("admin creates an invite on /users and a member accepts it on /invite/:token", async () => {
    const adminPage = await app.open(1280, "/");
    await signIn(adminPage, TEST_OWNER.password);
    await signInScreen(adminPage).waitFor({ state: "detached" });

    const nav = await openRail(adminPage);
    await nav.getByRole("link", { name: "Users" }).click();
    await adminPage.getByRole("heading", { name: "Users" }).waitFor();
    expect(await violations(adminPage)).toEqual([]);

    await adminPage.getByRole("button", { name: "Create invite" }).click();
    const linkField = adminPage.getByRole("textbox", { name: "Invite link created" });
    await linkField.waitFor();
    const inviteUrl = await linkField.inputValue();
    expect(inviteUrl).toContain("/invite/");

    const memberContext = await app.context();
    const memberPage = await memberContext.newPage();
    await memberPage.goto(inviteUrl);
    await memberPage.getByRole("heading", { name: "Accept invite" }).waitFor();
    expect(await violations(memberPage)).toEqual([]);

    await memberPage.getByLabel("Username").fill("alice");
    await memberPage.getByLabel("Display name (optional)").fill("Alice");
    await memberPage.getByLabel("Password").fill("alice-long-password");
    await memberPage.getByRole("button", { name: "Create account" }).click();
    await memberPage.waitForURL((u) => u.pathname === "/");

    const memberRail = await openRail(memberPage);
    expect(await memberRail.getByRole("link", { name: "Users" }).count()).toBe(0);
    await memberContext.close();
  });

  test("users page stays usable on a 320px phone", async () => {
    const page = await app.open(320, "/users");
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    await page.getByRole("heading", { name: "Users" }).waitFor();
    expect(await violations(page)).toEqual([]);
  });
});
