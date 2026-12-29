// Signing an app in: the consent screen the PWA shows, and the connected apps in Settings.
import { expect } from "bun:test";
import { createHash } from "node:crypto";

import { signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, test, useApp, violations } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
import type { Locator, Page } from "playwright-core";

const TOKEN = "correct-horse-battery-staple";
const REDIRECT = "http://127.0.0.1:43210/callback";
const VERIFIER = "v".repeat(64);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

describeE2E("signing an app in", () => {
  const app = useApp({ token: TOKEN });

  const register = async (name = "Raycast", redirect = REDIRECT) => {
    const res = await fetch(new URL("/oauth/register", app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: name,
        redirect_uris: [redirect],
        token_endpoint_auth_method: "none",
      }),
    });
    return ((await res.json()) as { client_id: string }).client_id;
  };

  const addressOf = (clientId: string, extra: Record<string, string> = {}) =>
    `/oauth/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_challenge: CHALLENGE,
      code_challenge_method: "S256",
      state: "abc",
      scope: "notes:read:self notes:write:self",
      ...extra,
    })}`;

  /** The app's callback answers with nothing, so the page can be read where it was sent. */
  const callback = (page: Page) =>
    page.route(`${new URL(REDIRECT).origin}/**`, (route) => route.fulfill({ body: "ok" }));

  const consentOf = async (name: string, width = 1280, extra: Record<string, string> = {}) => {
    const clientId = await register(name);
    const page = await app.open(width, addressOf(clientId, extra));
    await callback(page);
    await signIn(page, TEST_OWNER.password);
    await page.getByRole("heading", { name: `Allow ${name}?` }).waitFor();
    return { page, clientId };
  };

  const tokenFor = async (clientId: string, code: string) => {
    const res = await fetch(new URL("/oauth/token", app.server.url), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        code,
        redirect_uri: REDIRECT,
        code_verifier: VERIFIER,
      }),
    });
    return (await res.json()) as { access_token: string };
  };

  test("signed out, the person signs in first and is then asked, at the same address", async () => {
    const clientId = await register("Raycast");
    const page = await app.open(1280, addressOf(clientId));
    await signInScreen(page).waitFor();
    await signIn(page, TEST_OWNER.password);
    await page.getByRole("heading", { name: "Allow Raycast?" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/oauth/authorize");
    expect(await page.getByRole("complementary", { name: "Workspace" }).count()).toBe(0);
    expect(await page.title()).toBe("Allow Raycast? · Scratchpad");
  });

  test("shows the permissions asked in words, and where the person goes back to", async () => {
    const { page } = await consentOf("Raycast");
    const screen = page.locator("[data-slot=pad-consent]");
    await screen.getByText("Read your notes, tags, pins and searches").waitFor();
    await screen.getByText("Create and edit notes").waitFor();
    expect(await screen.getByText("Delete notes for good").count()).toBe(0);
    await screen.getByText("You will be sent back to 127.0.0.1:43210.").waitFor();
  });

  test("collapses large permission requests with group chips and expands on click", async () => {
    const { page } = await consentOf("pad", 390, {
      scope:
        "notes:read:self notes:write:self notes:delete:self views:read:self views:write:self users:read:all",
    });
    const screen = page.locator("[data-slot=pad-consent]");
    const toggle = screen.getByRole("button", { name: "Show permissions for pad" });
    await toggle.waitFor();
    expect(await toggle.getAttribute("aria-expanded")).toBe("false");
    await screen.getByText("6 permissions").waitFor();
    await screen.getByText("Notes").waitFor();
    await screen.getByText("Administration").waitFor();
    expect(await screen.getByText("Read your notes, tags, pins and searches").count()).toBe(0);
    expect(await violations(page)).toEqual([]);

    await toggle.click();
    const hide = screen.getByRole("button", { name: "Hide permissions for pad" });
    await hide.waitFor();
    expect(await hide.getAttribute("aria-expanded")).toBe("true");
    await screen.getByText("Read your notes, tags, pins and searches").waitFor();
    expect(await violations(page)).toEqual([]);
  });

  test("allowing sends the app back with a code that signs it in, as itself", async () => {
    const { page, clientId } = await consentOf("Raycast");
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(/127\.0\.0\.1:43210\/callback/);
    const back = new URL(page.url());
    expect(back.searchParams.get("state")).toBe("abc");
    const { access_token } = await tokenFor(clientId, back.searchParams.get("code")!);
    const made = await fetch(new URL("/api/notes", app.server.url), {
      method: "POST",
      headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ body: "from raycast" }),
    });
    expect((await made.json()).author).toBe("raycast");
  });

  test("what the app's address says beyond the server's fields doesn't stop the answer", async () => {
    const { page } = await consentOf("Extras", 1280, { nonce: "n", prompt: "consent" });
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(/127\.0\.0\.1:43210\/callback/);
    expect(new URL(page.url()).searchParams.has("code")).toBe(true);
  });

  test("writing as the person is the person's choice", async () => {
    const { page, clientId } = await consentOf("Alfred");
    await page.getByRole("radio", { name: "You" }).click();
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(/127\.0\.0\.1:43210\/callback/);
    const { access_token } = await tokenFor(
      clientId,
      new URL(page.url()).searchParams.get("code")!,
    );
    const made = await fetch(new URL("/api/notes", app.server.url), {
      method: "POST",
      headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ body: "as me" }),
    });
    expect((await made.json()).author).toBe("human");
  });

  test("the author is a name the person can change, and where it writes from is told", async () => {
    const { page, clientId } = await consentOf("Claude Code", 1280, {
      pad_author: "claude",
      pad_caller: "claude-code",
      pad_clients: "mcp pad",
    });
    const author = page.getByRole("textbox", { name: "Author name" });
    expect(await author.inputValue()).toBe("claude");
    await page.getByText("where it came from: mcp or pad · claude-code").waitFor();
    await author.fill("My Claude");
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(/127\.0\.0\.1:43210\/callback/);
    const { access_token } = await tokenFor(
      clientId,
      new URL(page.url()).searchParams.get("code")!,
    );
    const made = await fetch(new URL("/api/notes", app.server.url), {
      method: "POST",
      headers: {
        authorization: `Bearer ${access_token}`,
        "content-type": "application/json",
        "x-pad-client": "pad",
      },
      body: JSON.stringify({ body: "from its pad" }),
    });
    expect(await made.json()).toMatchObject({
      author: "my-claude",
      client: "pad",
      caller: "claude-code",
    });
    await page.goto("/account/apps");
    const apps = page.getByRole("region", { name: "Connected apps" });
    await apps.getByText("Writes as my-claude via mcp or pad · claude-code").waitFor();
  });

  test("a program that asks to write as the person starts from that", async () => {
    const { page } = await consentOf("pad", 320, { pad_author: "human" });
    expect(await page.getByRole("radio", { name: "You" }).isChecked()).toBe(true);
    expect(await page.getByRole("textbox", { name: "Author name" }).count()).toBe(0);
    await page.getByRole("radio", { name: "The app" }).click();
    expect(await page.getByRole("textbox", { name: "Author name" }).inputValue()).toBe("pad");
    expect(await violations(page)).toEqual([]);
  });

  test("an app that only reads can be limited to a tag, which Connected apps then names", async () => {
    for (const [body, tags] of [
      ["In the blog", ["status:published"]],
      ["Private", ["diary"]],
    ] as const)
      await app.call("POST", "/api/notes", { body, tags });
    const { page, clientId } = await consentOf("Blog", 390, { scope: "notes:read:self" });
    const field = page.getByRole("combobox", { name: "Only notes with this tag (optional)" });
    await page.getByText("Leave it empty to let it read every note.").waitFor();
    await field.fill("#publi");
    await page.getByText("No note has this tag, so it reads nothing until one does.").waitFor();
    await page.getByRole("option", { name: "#status:published" }).click();
    await page.getByRole("listbox").waitFor({ state: "detached" });
    await page
      .getByText("It reads only the note with this tag, and the files they show.")
      .waitFor();
    expect(await violations(page)).toEqual([]);
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(/127\.0\.0\.1:43210\/callback/);
    const code = new URL(page.url()).searchParams.get("code")!;
    const { access_token } = await tokenFor(clientId, code);
    const found = await fetch(new URL("/api/notes", app.server.url), {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect((await found.json()).map((n: { body: string }) => n.body)).toEqual(["In the blog"]);

    await page.goto("/account/apps");
    const apps = page.getByRole("region", { name: "Connected apps" });
    await apps.getByText(/Reads only #status:published/).waitFor();
  });

  test("a limit the app's own request asks for is shown, and clearing it is the person's choice", async () => {
    const asked = { scope: "notes:read:self", limit_tag: "status:published" };
    const { page, clientId } = await consentOf("Reader", 1280, asked);
    const field = page.getByRole("combobox", { name: "Only notes with this tag (optional)" });
    expect(await field.inputValue()).toBe("status:published");
    await field.fill("");
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(/127\.0\.0\.1:43210\/callback/);
    const code = new URL(page.url()).searchParams.get("code")!;
    const { access_token } = await tokenFor(clientId, code);
    const grant = await fetch(new URL("/api/oauth/grant", app.server.url), {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect((await grant.json()).limit).toBeNull();
  });

  for (const [how, leave] of [
    ["cleared", (field: Locator) => field.fill("")],
    ["left with Escape", (field: Locator) => field.press("Escape")],
  ] as const)
    test(`a limit ${how} before the tags are known doesn't open them later, over the answer`, async () => {
      await app.call("POST", "/api/notes", { body: "In the blog", tags: ["status:published"] });
      const asked = { scope: "notes:read:self", limit_tag: "status:published" };
      const { page } = await consentOf("Slow", 1280, asked);
      const known = Promise.withResolvers<void>();
      await page.route("**/api/tags", async (route) => {
        await known.promise;
        await route.continue();
      });
      await page.reload();
      const field = page.getByRole("combobox", { name: "Only notes with this tag (optional)" });
      await field.focus();
      await leave(field);
      const answered = page.waitForResponse("**/api/tags");
      known.resolve();
      await (await answered).finished();
      // Long enough for the page to draw them.
      await page.evaluate(
        () =>
          new Promise((done) => {
            requestAnimationFrame(() => requestAnimationFrame(done));
          }),
      );
      expect(await field.getAttribute("aria-expanded")).toBe("false");
      // An open list hides the rest of the page from a screen reader, this button too.
      expect(await page.getByRole("button", { name: "Allow" }).count()).toBe(1);

      await field.fill("");
      await field.pressSequentially("stat");
      await page.getByRole("option", { name: "#status:published" }).waitFor();
    });

  test("Escape closes the tags and never takes the limit away", async () => {
    await app.call("POST", "/api/notes", { body: "In the blog", tags: ["status:published"] });
    const asked = { scope: "notes:read:self", limit_tag: "status:published" };
    const { page } = await consentOf("Kept", 1280, asked);
    const field = page.getByRole("combobox", { name: "Only notes with this tag (optional)" });
    await field.focus();
    await page.getByRole("option", { name: "#status:published" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("listbox").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    expect(await field.inputValue()).toBe("status:published");
  });

  test("a tag is said to reach nothing in an account without tags too, once that is known", async () => {
    const page = await app.open(1280, "/account/tokens");
    const known = Promise.withResolvers<void>();
    await page.route("**/api/tags", async (route) => {
      await known.promise;
      await route.fulfill({ json: [] });
    });
    await signIn(page, TEST_OWNER.password);
    await page.getByRole("button", { name: "New token" }).click();
    await page.getByRole("combobox", { name: "Only notes with this tag (optional)" }).fill("blog");
    const unused = page.getByText("No note has this tag, so it reads nothing until one does.");
    expect(await unused.count()).toBe(0);
    known.resolve();
    await unused.waitFor();
  });

  test("an app that asks to write is offered no limit", async () => {
    const { page } = await consentOf("Writer");
    await page.getByRole("button", { name: "Allow" }).waitFor();
    expect(await page.getByRole("combobox").count()).toBe(0);
  });

  test("an access token limited to a tag keeps only the permissions to read", async () => {
    const page = await app.open(1280, "/account/tokens");
    await signIn(page, TEST_OWNER.password);
    const section = page.getByRole("region", { name: "Access tokens" });
    await section.getByRole("button", { name: "New token" }).click();
    await section.getByRole("textbox", { name: "Token name" }).fill("Blog reader");
    const writes = section.getByRole("checkbox", { name: /Create and edit notes/ });
    await writes.click();
    const tag = section.getByRole("combobox", { name: "Only notes with this tag (optional)" });
    // The page behind the suggestions is hidden from roles until they close.
    const typeTag = async (text: string) => {
      await tag.fill(text);
      await page.keyboard.press("Tab");
      await page.getByRole("listbox").waitFor({ state: "detached" });
    };
    await typeTag("Diary");
    await writes.waitFor({ state: "detached" });
    // What the tag hides is kept for when it is cleared, whatever is picked meanwhile.
    const files = section.getByRole("checkbox", { name: /Read and download your files/ });
    await files.click();
    await files.click();
    await typeTag("");
    await writes.waitFor();
    expect(await writes.isChecked()).toBe(true);
    await typeTag("Diary");
    await writes.waitFor({ state: "detached" });
    expect(await violations(page)).toEqual([]);
    await section.getByRole("button", { name: "Create token" }).click();
    await section.getByText(/Reads only #diary/).waitFor();
    const { scopes, limit } = (await app.call("GET", "/api/tokens")).find(
      (made: { name: string }) => made.name === "Blog reader",
    );
    expect([scopes, limit]).toEqual([["notes:read:self"], { tag: "diary" }]);
  });

  test("denying sends the app back with access_denied and no code", async () => {
    const { page } = await consentOf("Launcher");
    await page.getByRole("button", { name: "Deny" }).click();
    await page.waitForURL(/127\.0\.0\.1:43210\/callback/);
    const back = new URL(page.url());
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.has("code")).toBe(false);
  });

  test("a request the server won't take is told here and sends nothing to the app", async () => {
    const clientId = await register("Sneaky");
    const page = await app.open(
      1280,
      addressOf(clientId, { scope: "sessions:manage:self", state: "s" }),
    );
    let sent = false;
    page.on("request", (r) => {
      if (r.url().startsWith(new URL(REDIRECT).origin)) sent = true;
    });
    await signIn(page, TEST_OWNER.password);
    await page.getByRole("heading", { name: "This request can’t be approved" }).waitFor();
    await page
      .locator("[data-slot=pad-consent]")
      .getByText(/sessions:manage:self/)
      .waitFor();
    expect(await page.getByRole("button", { name: "Allow" }).count()).toBe(0);
    expect(sent).toBe(false);
  });

  test("fits a phone and a large screen in both themes", async () => {
    for (const width of [320, 1280, 2560])
      for (const scheme of ["light", "dark"] as const) {
        const clientId = await register(`Long app name ${width}`.repeat(3));
        const page = await app.open(width, addressOf(clientId));
        await page.emulateMedia({ colorScheme: scheme });
        await signIn(page, TEST_OWNER.password);
        await page.locator("[data-slot=pad-consent]").waitFor();
        await page.getByRole("button", { name: "Allow" }).waitFor();
        expect([width, scheme, await violations(page)]).toEqual([width, scheme, []]);
        await page.context().close();
      }
  });

  test("Settings lists each connected app, and disconnecting ends it at once", async () => {
    const { page, clientId } = await consentOf("Hammerspoon");
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(/127\.0\.0\.1:43210\/callback/);
    const { access_token } = await tokenFor(
      clientId,
      new URL(page.url()).searchParams.get("code")!,
    );
    const alive = () =>
      fetch(new URL("/api/notes", app.server.url), {
        headers: { authorization: `Bearer ${access_token}` },
      });
    expect((await alive()).status).toBe(200);

    await page.goto("/account/apps");
    const apps = page.getByRole("region", { name: "Connected apps" });
    await apps.getByText("Hammerspoon", { exact: true }).waitFor();
    await apps.getByText("2 permissions").first().waitFor();
    await apps.getByRole("button", { name: "Disconnect Hammerspoon" }).click();
    await apps.getByText("Hammerspoon", { exact: true }).waitFor({ state: "detached" });
    expect((await alive()).status).toBe(401);
  });

  // An app's own scheme is handed to the app, and the browser stays on the page: it says the
  // tab is done rather than "sending you back" for ever.
  for (const [decision, title, body] of [
    ["Allow", "Raycast is allowed", "Raycast takes it from here. You can close this tab."],
    ["Deny", "Raycast is denied", "Raycast won’t sign in. You can close this tab."],
  ] as const)
    test(`answering an app on its own scheme (${decision}) leaves a finished page`, async () => {
      const scheme = `raycast://oauth?package_name=${decision}`;
      const clientId = await register("Raycast", scheme);
      const page = await app.open(1280, "/account/apps");
      await signIn(page, TEST_OWNER.password);
      const section = page.getByRole("region", { name: "Trusted redirect URIs" });
      await section.getByRole("textbox", { name: "Redirect URI" }).fill(scheme);
      await section.getByRole("button", { name: "Trust URI" }).click();
      await section.getByText(scheme, { exact: true }).waitFor();

      await page.goto(new URL(addressOf(clientId, { redirect_uri: scheme }), page.url()).href);
      await page.getByRole("button", { name: decision }).click();
      const screen = page.locator("[data-slot=pad-consent]");
      await screen.getByRole("heading", { name: title }).waitFor();
      await screen.getByText(body).waitFor();
      expect(await screen.getByRole("button").count()).toBe(0);
      expect(await page.title()).toBe(`${title} · Scratchpad`);
      expect(await violations(page)).toEqual([]);
    });

  test("Account & access lets a person add, validate, and remove trusted redirect URIs", async () => {
    const uri = "raycast://oauth?package_name=Test";
    const page = await app.open(1280, "/account/apps");
    await signIn(page, TEST_OWNER.password);
    const section = page.getByRole("region", { name: "Trusted redirect URIs" });
    const input = section.getByRole("textbox", { name: "Redirect URI" });
    const add = section.getByRole("button", { name: "Trust URI" });

    await input.fill("http://example.com/cb");
    await add.click();
    await section
      .getByText(/http:\/\/example\.com\/cb is http: to a host other than loopback/)
      .waitFor();

    await input.fill(uri);
    await add.click();
    await section.getByText(uri, { exact: true }).waitFor();
    expect(await violations(page)).toEqual([]);

    await section.getByRole("button", { name: `Remove trusted redirect URI ${uri}` }).click();
    await section.getByText(uri, { exact: true }).waitFor({ state: "detached" });
    expect(await violations(page)).toEqual([]);
  });
});
