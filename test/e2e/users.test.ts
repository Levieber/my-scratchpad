// End-to-end flow for `/account` hub and `/invite#<token>`: admin invites a member from
// `/account/invites`, member accepts on the standalone invite page, lands signed in, and cannot see
// or call admin user/invite routes.
import { expect } from "bun:test";

import { openRail, signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, settled, test, useApp, violations } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";

const TOKEN = "users-e2e-token";

describeE2E("account and access", () => {
  const app = useApp({ token: TOKEN });

  test("admin navigates Account & access submenu and collapses roles", async () => {
    const adminPage = await app.open(1280, "/");
    await signIn(adminPage, TEST_OWNER.password);
    await signInScreen(adminPage).waitFor({ state: "detached" });

    const nav = await openRail(adminPage);
    await nav.getByRole("button", { name: "Expand Account & access menu" }).click();
    await nav.getByRole("link", { name: "Invites" }).click();
    await adminPage.getByRole("heading", { name: "Account & access" }).waitFor();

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
  });

  test("admin invites a member, member sees no admin links, and admin removes member", async () => {
    const adminPage = await app.open(1280, "/account/invites");
    await signIn(adminPage, TEST_OWNER.password);
    await signInScreen(adminPage).waitFor({ state: "detached" });

    await adminPage.getByRole("button", { name: "Create invite" }).click();
    const linkField = adminPage.getByRole("textbox", { name: "Invite link created" });
    await linkField.waitFor();
    const inviteUrl = await linkField.inputValue();
    expect(inviteUrl).toContain("/invite#");

    const memberContext = await app.context();
    const memberPage = await memberContext.newPage();
    const secret = new URL(inviteUrl).hash.slice(1);
    const asked: string[] = [];
    memberPage.on("request", (r) => asked.push(r.url().split("#")[0]!));
    await memberPage.goto(inviteUrl);
    await memberPage.getByRole("heading", { name: "Accept invite" }).waitFor();
    expect(await violations(memberPage)).toEqual([]);

    await memberPage.getByLabel("Username").fill("alice");
    await memberPage.getByLabel("Display name (optional)").fill("Alice");
    await memberPage.getByLabel("Password").fill("alice-long-password");
    await memberPage.getByRole("button", { name: "Create account" }).click();
    await memberPage.waitForURL((u) => u.pathname === "/");
    expect(asked.some((url) => new URL(url).pathname === "/api/invites/accept")).toBe(true);
    expect(asked.filter((url) => url.includes(secret))).toEqual([]);

    const memberRail = await openRail(memberPage);
    await memberRail.getByRole("button", { name: "Expand Account & access menu" }).click();
    expect(await memberRail.getByRole("link", { name: "Members" }).count()).toBe(0);
    expect(await memberRail.getByRole("link", { name: "Invites" }).count()).toBe(0);
    expect(await memberRail.getByRole("link", { name: "Roles" }).count()).toBe(0);

    // Admin sees Alice on /account/members and can remove her; Alice gets signed out.
    await adminPage.goto(new URL("/account/members", adminPage.url()).toString());
    await adminPage.getByRole("button", { name: "Remove Alice" }).click();
    await adminPage.getByRole("alertdialog").waitFor();
    expect(await violations(adminPage)).toEqual([]);
    await adminPage.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await adminPage.getByText("Removed Alice.").waitFor();

    // Removed by mistake: she is listed until she is erased, and restoring says what is lost.
    const gone = adminPage.getByRole("region", { name: "Removed accounts" });
    await gone.getByText("@alice").waitFor();
    await gone.getByRole("button", { name: "Restore Alice" }).click();
    const asking = adminPage.getByRole("alertdialog");
    await asking.getByText("earlier backups don't come back").waitFor();
    expect(await violations(adminPage)).toEqual([]);
    await asking.getByRole("button", { name: "Restore" }).click();
    await adminPage.getByText("Restored Alice.").waitFor();
    await gone.waitFor({ state: "detached" });
    await adminPage.getByRole("button", { name: "Remove Alice" }).waitFor();
    await memberPage.goto(new URL("/", memberPage.url()).toString());
    await signIn(memberPage, "alice-long-password", "alice");
    await signInScreen(memberPage).waitFor({ state: "detached" });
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

  test("changes the password, which signs the other browser out", async () => {
    const NEXT = "a-brand-new-password";
    const adminPage = await app.open(1280, "/account/invites");
    await signIn(adminPage, TEST_OWNER.password);
    await signInScreen(adminPage).waitFor({ state: "detached" });
    await adminPage.getByRole("button", { name: "Create invite" }).click();
    const linkField = adminPage.getByRole("textbox", { name: "Invite link created" });
    await linkField.waitFor();

    const page = await (await app.context()).newPage();
    await page.goto(await linkField.inputValue());
    await page.getByLabel("Username").fill("carol");
    await page.getByLabel("Password").fill("carol-long-password");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("heading", { name: "Accept invite" }).waitFor({ state: "detached" });
    const elsewhere = await fetch(new URL("/api/session", app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "carol", password: "carol-long-password" }),
    });
    const cookie = elsewhere.headers.getSetCookie()[0]!.split(";")[0]!;

    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(new URL("/account", page.url()).toString());
    const current = page.getByLabel("Current password");
    const next = page.getByLabel("New password", { exact: true });
    const again = page.getByLabel("New password again");
    const submit = page.getByRole("button", { name: "Change password" });
    await current.fill("not-the-password");
    await next.fill("short");
    await submit.click();
    await page.getByText("Use 10–128 characters.").waitFor();
    await next.fill(NEXT);
    await again.fill(`${NEXT}r`);
    await submit.click();
    await page.getByText("The two new passwords are different.").waitFor();
    expect(await again.evaluate((el) => el === document.activeElement)).toBe(true);

    // The wrong current password is said in place: what was typed stays, and nobody is signed out.
    await again.fill(NEXT);
    await submit.click();
    await page.getByText("The current password is wrong").waitFor();
    expect(await next.inputValue()).toBe(NEXT);
    expect(await signInScreen(page).count()).toBe(0);
    // A field's hint takes no height from its input.
    const heights = [current, next, again].map(async (f) => (await f.boundingBox())!.height);
    expect(new Set(await Promise.all(heights)).size).toBe(1);
    expect(await violations(page)).toEqual([]);

    await current.fill("carol-long-password");
    await submit.click();
    await page.getByText("Password changed. Your other browsers are signed out.").waitFor();
    expect(await current.inputValue()).toBe("");
    const other = await fetch(new URL("/api/session", app.server.url), { headers: { cookie } });
    expect(other.status).toBe(401);

    // Leaving asks for it as well, and says a wrong one in the dialog, which stays open.
    await page.getByRole("button", { name: "Leave instance" }).click();
    const dialog = page.getByRole("alertdialog");
    const confirm = dialog.getByRole("button", { name: "Delete my account" });
    const password = dialog.getByLabel("Current password");
    await confirm.click();
    expect(await password.evaluate((el) => el === document.activeElement)).toBe(true);
    await password.fill("not-the-password");
    await confirm.click();
    await dialog.getByText("The current password is wrong").waitFor();
    expect(await violations(page)).toEqual([]);
    if (process.env["SHOT"]) await page.screenshot({ path: process.env["SHOT"] });
    await password.fill(NEXT);
    await password.press("Enter");
    await signInScreen(page).waitFor();
  }, 30_000);

  test("a reset link lets someone who forgot their password back in, once", async () => {
    const adminPage = await app.open(1280, "/account/invites");
    await signIn(adminPage, TEST_OWNER.password);
    await signInScreen(adminPage).waitFor({ state: "detached" });
    await adminPage.getByRole("button", { name: "Create invite" }).click();
    const invite = await adminPage
      .getByRole("textbox", { name: "Invite link created" })
      .inputValue();
    const page = await (await app.context()).newPage();
    await page.goto(invite);
    await page.getByLabel("Username").fill("dora");
    await page.getByLabel("Password").fill("dora-forgets-this");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL((u) => u.pathname === "/");

    await adminPage.goto(new URL("/account/members", adminPage.url()).toString());
    await adminPage.getByRole("button", { name: "Reset the password of dora" }).click();
    const field = adminPage.getByRole("textbox", { name: "Password reset link for dora" });
    const link = await field.inputValue();
    expect(link).toContain("/reset#");
    expect(await violations(adminPage)).toEqual([]);
    // On a phone the actions go under the name instead of squeezing it.
    await adminPage.setViewportSize({ width: 320, height: 640 });
    const name = adminPage
      .getByRole("region", { name: "Members", exact: true })
      .getByText("dora", { exact: true });
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const action = adminPage.getByRole("button", { name: "Reset the password of dora" });
    const joined = (await adminPage.getByText("@dora · Joined").boundingBox())!;
    expect((await action.boundingBox())!.y).toBeGreaterThanOrEqual(joined.y + joined.height);

    // One made by mistake is listed and revoked, and its card goes with it.
    const revoke = adminPage.getByRole("button", {
      name: "Revoke the password reset link for dora",
    });
    await revoke.click();
    await revoke.waitFor({ state: "detached" });
    await field.waitFor({ state: "detached" });
    await page.goto(link);
    await page.getByText("This password reset link isn't valid any more.").waitFor();
    await action.click();
    const sent = await field.inputValue();

    const phone = await (await app.context()).newPage();
    await phone.setViewportSize({ width: 320, height: 640 });
    const asked: string[] = [];
    phone.on("request", (r) => asked.push(r.url().split("#")[0]!));
    await phone.goto(sent);
    await phone.getByText("For @dora.").waitFor();
    expect(await violations(phone)).toEqual([]);
    const next = phone.getByLabel("New password", { exact: true });
    const again = phone.getByLabel("New password again");
    const save = phone.getByRole("button", { name: "Save and sign in" });
    await next.fill("dora-remembers-this");
    await again.fill("dora-remembers-that");
    await save.click();
    await phone.getByText("The two new passwords are different.").waitFor();
    await again.fill("dora-remembers-this");
    await save.click();
    await phone.waitForURL((u) => u.pathname === "/");
    await openRail(phone);
    expect(asked.filter((url) => url.includes(new URL(sent).hash.slice(1)))).toEqual([]);

    // Her other browser is out, and the link is spent.
    await page.goto(new URL("/", page.url()).toString());
    await signInScreen(page).waitFor();
    await page.goto(sent);
    await page.getByText("This password reset link has already been used.").waitFor();
  }, 30_000);

  test("account hub stays usable on a 320px phone", async () => {
    const page = await app.open(320, "/account/tokens");
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    await page.getByRole("heading", { name: "Account & access" }).waitFor();
    await page.getByRole("region", { name: "Access tokens" }).waitFor();
    expect(await violations(page)).toEqual([]);
  });

  test("access tokens create form fits inside its card across 320–1280px", async () => {
    const page = await app.open(721, "/account/tokens");
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    const region = page.getByRole("region", { name: "Access tokens" });
    await region.waitFor();
    await region.getByRole("button", { name: "New token" }).click();
    await region.locator("form").waitFor();
    const widths = [320, 720, 721, 800, 900, 1024, 1055, 1056, 1080, 1280];
    const overflows: string[] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      // The rail folds away on the next frame, and until then takes its room from the form.
      await settled(page);
      const found = await region.locator("form").evaluate((form) => {
        const problems: string[] = [];
        const doc = document.documentElement;
        if (doc.scrollWidth > doc.clientWidth + 1) {
          problems.push(`page scrollWidth ${doc.scrollWidth} > clientWidth ${doc.clientWidth}`);
        }
        const box = form.getBoundingClientRect();
        for (const el of form.querySelectorAll(
          "input, button, select, fieldset, label, [role=combobox]",
        )) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.right > box.right + 1) {
            const label =
              el.getAttribute("aria-label") ||
              el.textContent?.trim().slice(0, 40) ||
              el.tagName.toLowerCase();
            problems.push(
              `${el.tagName.toLowerCase()}(${label}) right ${r.right.toFixed(1)} > form.right ${box.right.toFixed(1)} (form.width ${box.width.toFixed(1)})`,
            );
          }
        }
        return problems;
      });
      if (found.length) overflows.push(`${width}px: ${found.slice(0, 5).join("; ")}`);
    }
    expect(overflows).toEqual([]);
  });

  test("invite form shows username and password rules and localized errors", async () => {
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
    await memberPage.getByRole("heading", { name: "Accept invite" }).waitFor();

    const userInput = memberPage.getByLabel("Username");
    const passInput = memberPage.getByLabel("Password");
    const userHint = memberPage.getByText(/3–32 characters: letters, digits/);
    const passHint = memberPage.getByText("10–128 characters.");
    await userHint.waitFor();
    await passHint.waitFor();
    expect(await userInput.getAttribute("aria-describedby")).toContain(
      await userHint.getAttribute("id"),
    );
    expect(await passInput.getAttribute("aria-describedby")).toContain(
      await passHint.getAttribute("id"),
    );

    await userInput.fill("ab");
    await passInput.fill("short");
    await memberPage.getByRole("button", { name: "Create account" }).click();
    await memberPage
      .getByText("Use 3–32 letters, digits, dots, underscores, or hyphens.")
      .waitFor();
    await memberPage.getByText("Use 10–128 characters.").waitFor();
    expect(await userInput.getAttribute("aria-invalid")).toBe("true");
    expect(await passInput.getAttribute("aria-invalid")).toBe("true");

    // Verify Portuguese hints and validation errors render without English fallback.
    await memberPage.evaluate(() => localStorage.setItem("pad-lang", "pt-BR"));
    await memberPage.reload();
    await memberPage.getByRole("heading", { name: "Aceitar convite" }).waitFor();
    await memberPage.getByText(/3–32 caracteres: letras, números/).waitFor();
    await memberPage.getByLabel("Usuário").fill("a!");
    await memberPage.getByLabel("Senha").fill("curta");
    await memberPage.getByRole("button", { name: "Criar conta" }).click();
    await memberPage
      .getByText("Use de 3 a 32 letras, números, pontos, sublinhados ou hifens.")
      .waitFor();
    await memberPage.getByText("Use de 10 a 128 caracteres.").waitFor();
    expect(await violations(memberPage)).toEqual([]);
    await memberContext.close();
  });

  test("Data & backups shows export to everyone and Back up now only to admins", async () => {
    const adminPage = await app.open(1280, "/account/backups");
    await signIn(adminPage, TEST_OWNER.password);
    await signInScreen(adminPage).waitFor({ state: "detached" });
    await adminPage.getByRole("heading", { name: "Data" }).waitFor();
    await adminPage.getByRole("main").getByRole("button", { name: "Export all" }).waitFor();
    await adminPage.getByRole("heading", { name: "Your backups" }).waitFor();
    await adminPage.getByRole("button", { name: "Back up now" }).waitFor();
    expect(await violations(adminPage)).toEqual([]);

    await adminPage.goto(new URL("/account/invites", adminPage.url()).toString());
    await adminPage.getByRole("button", { name: "Create invite" }).click();
    const inviteUrl = await adminPage
      .getByRole("textbox", { name: "Invite link created" })
      .inputValue();

    const memberContext = await app.context();
    const memberPage = await memberContext.newPage();
    await memberPage.goto(inviteUrl);
    await memberPage.getByLabel("Username").fill("dana");
    await memberPage.getByLabel("Password").fill("dana-long-password");
    await memberPage.getByRole("button", { name: "Create account" }).click();
    await memberPage.waitForURL((u) => u.pathname === "/");

    await memberPage.goto(new URL("/account/backups", memberPage.url()).toString());
    await memberPage.getByRole("heading", { name: "Data" }).waitFor();
    await memberPage.getByRole("main").getByRole("button", { name: "Export all" }).waitFor();
    await memberPage.getByRole("heading", { name: "Your backups" }).waitFor();
    expect(await memberPage.getByRole("button", { name: "Back up now" }).count()).toBe(0);
    expect(await violations(memberPage)).toEqual([]);
    await memberContext.close();
  });
});
