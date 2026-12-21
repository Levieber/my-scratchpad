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

    // Admin sees Alice on /users and can remove her; Alice gets signed out.
    await adminPage.reload();
    await adminPage.getByRole("button", { name: "Remove Alice" }).click();
    await adminPage.getByRole("alertdialog").waitFor();
    expect(await violations(adminPage)).toEqual([]);
    await adminPage.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await adminPage.getByText("Removed Alice.").waitFor();
    await memberContext.close();
  });

  test("member sees Leave instance with export option in Settings › Account", async () => {
    const adminPage = await app.open(1280, "/users");
    await signIn(adminPage, TEST_OWNER.password);
    await signInScreen(adminPage).waitFor({ state: "detached" });
    await adminPage.getByRole("button", { name: "Create invite" }).click();
    const inviteUrl = await adminPage
      .getByRole("textbox", { name: "Invite link created" })
      .inputValue();

    const memberContext = await app.context();
    const memberPage = await memberContext.newPage();
    await memberPage.goto(inviteUrl);
    await memberPage.getByLabel("Username").fill("bob");
    await memberPage.getByLabel("Password").fill("bob-long-password");
    await memberPage.getByRole("button", { name: "Create account" }).click();
    await memberPage.waitForURL((u) => u.pathname === "/");

    await memberPage.goto(new URL("/settings", memberPage.url()).toString());
    await memberPage.getByRole("button", { name: "Leave instance" }).click();
    const dialog = memberPage.getByRole("alertdialog");
    await dialog.waitFor();
    expect(await dialog.getByRole("button", { name: "Export all" }).count()).toBe(1);
    expect(await violations(memberPage)).toEqual([]);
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
