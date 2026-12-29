// The Raycast extension's own screens, in a page that stands in for Raycast (raycast-host.tsx),
// against a real server. Its requests are tested in test/integrations/raycast.test.ts, and what
// Raycast does with a screen is seen only in Raycast.
import { beforeAll, expect } from "bun:test";
import { join } from "node:path";

import type { Raycast } from "@test/e2e/raycast-host";
import { describeE2E, holdNext, test, useApp } from "@test/e2e/support";
import { ownerSessionCookies, ROOT } from "@test/support";
import type { Page } from "playwright-core";

const HOST = join(import.meta.dir, "raycast-host.tsx");
const EXTENSION = join(ROOT, "integrations/apps/raycast/src");
const READ_ONLY = "notes:read:self views:read:self";

declare const window: { raycast: Raycast };

/** A command with the stand-in in Raycast's place, as one script. */
async function built(command: string) {
  const entry = join(EXTENSION, "opened-by-the-test.tsx");
  const { outputs } = await Bun.build({
    entrypoints: [entry],
    files: {
      [entry]: `import { run } from "@raycast/api"; import Command from "./${command}"; run(Command);`,
    },
    target: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "raycast-host",
        setup(build) {
          build.onResolve({ filter: /^@raycast\/api$/ }, () => ({ path: HOST }));
          // One React: the extension has a copy of its own, and hooks fail between two.
          build.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, ({ path }) => ({
            path: Bun.resolveSync(path, ROOT),
          }));
          // Raycast's library loads these for hooks that no screen here uses.
          build.onResolve({ filter: /^node:/ }, ({ path }) => ({ path, namespace: "node" }));
          build.onLoad({ filter: /.*/, namespace: "node" }, () => ({
            contents:
              "const any = new Proxy(class {}, { get: (c, k) => (k in c ? c[k] : any), apply: () => any }); module.exports = any;",
            loader: "js",
          }));
        },
      },
    ],
  });
  return outputs[0]!.text();
}

describeE2E("the Raycast extension's screens", () => {
  const app = useApp({ token: "raycast-screens-token" });
  let script: string;
  let cookie: string;

  const asPerson = (path: string, body: object) =>
    fetch(new URL(path, app.server.url), {
      method: "POST",
      headers: { cookie, origin: app.server.url.origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  beforeAll(async () => {
    script = await built("search-notes");
    cookie = (await ownerSessionCookies(app.server)).headers.getSetCookie()[0]!.split(";")[0]!;
    const redirect_uri = "raycast://oauth?package_name=Extension";
    expect((await asPerson("/api/oauth/redirects", { redirect_uri })).status).toBe(201);
    await app.api.create({ title: "Private plan" });
  });

  const signInScreen = (page: Page) => page.getByRole("dialog", { name: "Sign in" });
  /** Every note the command holds, those of a list under an open form too. */
  const notes = (page: Page) => page.locator("li");

  /** Approves what the sign-in screen asks, or only `scope` of it. */
  async function approve(page: Page, scope?: string) {
    await signInScreen(page).waitFor();
    const asked = await page.evaluate(() => window.raycast.asked!.url);
    const request = Object.fromEntries(new URL(asked).searchParams);
    const res = await asPerson("/api/oauth/authorization", {
      ...request,
      ...(scope && { scope }),
      as: "human",
      decision: "allow",
    });
    const { redirect_to } = (await res.json()) as { redirect_to: string };
    const code = new URL(redirect_to).searchParams.get("code")!;
    await page.evaluate((c) => window.raycast.asked!.approve(c), code);
  }

  /** Search Notes, signed in and showing the note. */
  async function searchNotes(scope?: string) {
    const page = await (await app.context()).newPage();
    await page.route("**/raycast", (route) =>
      route.fulfill({
        contentType: "text/html",
        // Raycast runs a command in Node, whose `process` its library reads as it loads.
        body: '<!doctype html><main></main><script>process = { env: {} }</script><script src="/raycast.js"></script>',
      }),
    );
    await page.route("**/raycast.js", (route) =>
      route.fulfill({ contentType: "text/javascript; charset=utf-8", body: script }),
    );
    await page.goto("/raycast");
    await approve(page, scope);
    await notes(page).filter({ hasText: "Private plan" }).waitFor();
    return page;
  }

  const press = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true }).first().click();

  test("signing out leaves no note on the screen while it asks for the next sign-in", async () => {
    const page = await searchNotes();
    await press(page, "Sign out");
    await page.getByRole("alertdialog").getByRole("button").click();
    await signInScreen(page).waitFor();
    expect(await notes(page).count()).toBe(0);
  });

  test("signing in again shows no note from before while the next account's are read", async () => {
    const page = await searchNotes(READ_ONLY);
    await press(page, "Pin");
    await press(page, "Sign In Again");
    const held = await holdNext(page);
    await approve(page);
    await held.started;
    expect(await notes(page).count()).toBe(0);
    await held.release();
    await notes(page).first().waitFor();
  });

  test("changing the server leaves the command, which would go on with the last one's notes", async () => {
    const page = await searchNotes();
    await press(page, "Change Server…");
    await page.getByRole("heading", { name: "Raycast" }).waitFor();
    expect(await page.evaluate(() => window.raycast.settingsOpened)).toBe(1);
    expect(await notes(page).count()).toBe(0);
  });

  test("a form copies its text before the sign-in screen opens, and the list under it is emptied", async () => {
    const page = await searchNotes(READ_ONLY);
    await press(page, "New Note");
    await page.getByRole("textbox", { name: "Title" }).fill("Typed title");
    await page.getByRole("textbox", { name: "Body" }).fill("Typed body");
    await press(page, "Create Note");
    await press(page, "Copy Text and Sign In Again");
    await signInScreen(page).waitFor();
    expect(await page.evaluate(() => window.raycast.copied)).toEqual(["Typed title\n\nTyped body"]);
    const held = await holdNext(page);
    await approve(page);
    await held.started;
    expect(await notes(page).count()).toBe(0);
    await held.release();
    expect(await page.getByRole("textbox", { name: "Body" }).inputValue()).toBe("Typed body");
  });
});
