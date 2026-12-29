// The Raycast extension's own screens, in a page that stands in for Raycast (raycast-host.tsx),
// against a real server. Its requests are tested in test/integrations/raycast.test.ts, and what
// Raycast does with a screen is seen only in Raycast.
import { beforeAll, expect } from "bun:test";
import { join } from "node:path";

import type { Raycast } from "@test/e2e/raycast-host";
import { describeE2E, holdNext, test, useApp } from "@test/e2e/support";
import { ownerSessionCookies, ROOT } from "@test/support";
import type { BrowserContext, Page } from "playwright-core";

const HOST = join(import.meta.dir, "raycast-host.tsx");
const EXTENSION = join(ROOT, "integrations/apps/raycast/src");
const READ_ONLY = "notes:read:self views:read:self";

declare const window: { raycast: Raycast };

// In the place of Node's modules, which a page doesn't have. The library tells what is kept for one
// account from another's by a hash: here it is the text itself, so two are never taken for one.
const NODE = `
  const createHash = () => {
    let text = "";
    return { write: (more) => void (text += more), update: (more) => void (text += more), digest: () => text };
  };
  const any = new Proxy(class {}, {
    get: (made, key) => (key === "createHash" ? createHash : key in made ? made[key] : any),
    apply: () => any,
  });
  module.exports = any;`;

const SAVES = ["quick-add", "save-selection", "save-clipboard"] as const;
type Command = "search-notes" | "widgets/notes" | (typeof SAVES)[number];
const COMMANDS: Command[] = ["search-notes", "widgets/notes", ...SAVES];

/** A command, or the widget, with the stand-in in Raycast's place, as one script. */
async function built(command: Command) {
  const entry = join(EXTENSION, "opened-by-the-test.tsx");
  const run = SAVES.some((save) => save === command) ? "runWithoutScreen" : "run";
  const { outputs } = await Bun.build({
    entrypoints: [entry],
    files: {
      [entry]: `
        import { ${run} } from "@raycast/api";
        import Command from "./${command}";
        ${run}(Command);`,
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
            contents: NODE,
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
  const scripts = new Map<string, string>();
  let cookie: string;

  const asPerson = (path: string, body?: object, method = body ? "POST" : "GET") =>
    fetch(new URL(path, app.server.url), {
      method,
      headers: { cookie, origin: app.server.url.origin, "content-type": "application/json" },
      ...(body && { body: JSON.stringify(body) }),
    });

  beforeAll(async () => {
    await Promise.all(
      COMMANDS.map(async (command) => scripts.set(`/${command}.js`, await built(command))),
    );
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

  /** One person's Raycast, where every command and the widget share what is kept. */
  async function raycast() {
    const context = await app.context();
    await context.route("**/raycast/**", (route) => {
      const { pathname } = new URL(route.request().url());
      const script = scripts.get(pathname.replace("/raycast", ""));
      return script
        ? route.fulfill({ contentType: "text/javascript; charset=utf-8", body: script })
        : route.fulfill({
            contentType: "text/html",
            // Raycast runs a command in Node, whose globals its library reads.
            body: `<!doctype html><main></main><script>process = { env: {} }; Buffer = { isBuffer: () => false }</script><script src="${pathname}.js"></script>`,
          });
    });
    return context;
  }

  async function opened(context: BrowserContext, command: Command, text = "") {
    const page = await context.newPage();
    await page.goto(`/raycast/${command}?${new URLSearchParams({ text })}`);
    return page;
  }

  /** Search Notes, signed in and showing the note. */
  async function searchNotes(scope?: string, context?: BrowserContext) {
    const page = await opened(context ?? (await raycast()), "search-notes");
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

  /** The widget, in a Raycast where Search Notes signed in and the widget has kept the note. */
  async function widgetWithNotes() {
    const context = await raycast();
    const command = await searchNotes(undefined, context);
    const widget = await opened(context, "widgets/notes");
    await notes(widget).filter({ hasText: "Private plan" }).waitFor();
    await widget.close();
    return { context, command };
  }

  test("the widget shows what it kept for the same account when the server can't be reached", async () => {
    const { context } = await widgetWithNotes();
    await context.route("**/api/**", (route) => route.abort());
    const widget = await opened(context, "widgets/notes");
    await notes(widget).filter({ hasText: "Private plan" }).waitFor();
  });

  test("after another sign-in the widget shows nothing it kept from the one before", async () => {
    const { context, command } = await widgetWithNotes();
    await press(command, "Sign out");
    await command.getByRole("alertdialog").getByRole("button").click();
    await approve(command);
    await notes(command).first().waitFor();

    await context.route("**/api/**", (route) => route.abort());
    const widget = await opened(context, "widgets/notes");
    await widget.getByRole("heading").waitFor();
    expect(await notes(widget).count()).toBe(0);
  });

  test("signed out from the web app, the widget hides what it kept and offers to sign in", async () => {
    const { context } = await widgetWithNotes();
    const grants = (await (await asPerson("/api/oauth/grants")).json()) as { id: string }[];
    for (const { id } of grants) await asPerson(`/api/oauth/grants/${id}`, undefined, "DELETE");

    const widget = await opened(context, "widgets/notes");
    await widget.getByRole("heading", { name: "Signed out" }).waitFor();
    await widget.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    expect(await notes(widget).count()).toBe(0);
  });

  const savedAs = async (title: string) =>
    (await app.call<{ title: string }[]>("GET", "/api/notes?limit=100")).filter(
      (note) => note.title === title,
    ).length;

  for (const command of SAVES) {
    test(`${command} without the permission asks for it once, then saves one note`, async () => {
      const text = `Kept by ${command}`;
      const page = await opened(await raycast(), command, text);
      await approve(page, READ_ONLY);
      await press(page, "Copy Text");
      await approve(page);
      await page.waitForFunction(() => window.raycast.ended);
      expect(await page.evaluate(() => window.raycast)).toMatchObject({
        copied: [text],
        said: [`Note created: ${text}`],
      });
      expect(await savedAs(text)).toBe(1);
    });
  }

  test("a text whose sign-in is refused is saved nowhere, and can still be copied", async () => {
    const page = await opened(await raycast(), "save-selection", "Refused text");
    await approve(page, READ_ONLY);
    await signInScreen(page).waitFor();
    await page.evaluate(() => window.raycast.asked!.refuse());
    await page.waitForFunction(() => window.raycast.ended);
    await press(page, "Copy Text");
    expect(await page.evaluate(() => window.raycast.copied)).toEqual(["Refused text"]);
    expect(await savedAs("Refused text")).toBe(0);
  });

  test("a new sign-in without the permission either isn't followed by a third", async () => {
    const page = await opened(await raycast(), "save-selection", "Twice refused");
    await approve(page, READ_ONLY);
    await approve(page, READ_ONLY);
    await page.waitForFunction(() => window.raycast.ended);
    await page.getByRole("button", { name: "Copy Text" }).waitFor();
    expect(await savedAs("Twice refused")).toBe(0);
  });
});
