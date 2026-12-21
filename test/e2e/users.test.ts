// End-to-end flow for `/account` hub and `/invite/:token`: admin invites a member from
// `/account/invites`, member accepts on the standalone invite page, lands signed in, and cannot see
// or call admin user/invite routes.
import { expect } from "bun:test";

import { openRail, signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, test, useApp, violations } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";

const TOKEN = "users-e2e-token";

describeE2E("account and access", () => {
  const app = useApp({ token: TOKEN });

  test("admin navigates Account & access submenu, invites a member, collapses roles, and removes member", async () => {
    const adminPage = await app.open(1280, "/");
    await signIn(adminPage, TEST_OWNER.password);
    await signInScreen(adminPage).waitFor({ state: "detached" });

    const nav = await openRail(adminPage);
    await nav.getByRole("button", { name: "Expand Account & access menu" }).click();
    await nav.getByRole("link", { name: "Invites" }).click();
    await adminPage.getByRole("heading", { name: "Account & access" }).waitFor();
    expect(await violations(adminPage)).toEqual([]);

    await adminPage.getByRole("button", { name: "Create invite" }).click();
    const linkField = adminPage.getByRole("textbox", { name: "Invite link created" });
    await linkField.waitFor();
    const inviteUrl = await linkField.inputValue();
    expect(inviteUrl).toContain("/invite/");

    // Roles permissions start collapsed and expand on click.
    await nav.getByRole("link", { name: "Roles" }).click();
    const adminRoleToggle = adminPage.getByRole("button", { name: "Show permissions for Admin" });
    await adminRoleToggle.waitFor();
    expect(await adminRoleToggle.getAttribute("aria-expanded")).toBe("false");
    await adminRoleToggle.click();
    const hideToggle = adminPage.getByRole("button", { name: "Hide permissions for Admin" });
    await hideToggle.waitFor();
    expect(await hideToggle.getAttribute("aria-expanded")).toBe("true");
    expect(await violations(adminPage)).toEqual([]);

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
    await memberRail.getByRole("button", { name: "Expand Account & access menu" }).click();
    expect(await memberRail.getByRole("link", { name: "Members" }).count()).toBe(0);
    expect(await memberRail.getByRole("link", { name: "Invites" }).count()).toBe(0);
    expect(await memberRail.getByRole("link", { name: "Roles" }).count()).toBe(0);

    // Admin sees Alice on /account/members and can remove her; Alice gets signed out.
    await nav.getByRole("link", { name: "Members" }).click();
    await adminPage.getByRole("button", { name: "Remove Alice" }).click();
    await adminPage.getByRole("alertdialog").waitFor();
    expect(await violations(adminPage)).toEqual([]);
    await adminPage.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await adminPage.getByText("Removed Alice.").waitFor();
    await memberContext.close();
  });

  test("member sees Leave instance with export option on /account", async () => {
    const adminPage = await app.open(1280, "/account/invites");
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

    await memberPage.goto(new URL("/account", memberPage.url()).toString());
    await memberPage.getByRole("button", { name: "Leave instance" }).click();
    const dialog = memberPage.getByRole("alertdialog");
    await dialog.waitFor();
    expect(await dialog.getByRole("button", { name: "Export all" }).count()).toBe(1);
    expect(await violations(memberPage)).toEqual([]);
    await memberContext.close();
  });

  test("account hub stays usable on a 320px phone", async () => {
    const page = await app.open(320, "/account/tokens");
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    await page.getByRole("heading", { name: "Account & access" }).waitFor();
    await page.getByRole("region", { name: "Access tokens" }).waitFor();
    expect(await violations(page)).toEqual([]);
  });
});
