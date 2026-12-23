// A new account's first steps in the app: the checklist on Home that ticks itself off, the starter
// notes it points into, and Settings, which brings both back.
import { expect } from "bun:test";

import { sameNames } from "@test/e2e/a11y";
import { describeE2E, eventually, test, useApp, violations } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
import type { Page } from "playwright-core";

const TOKEN = "get-started-e2e";

const card = (page: Page) => page.getByRole("region", { name: "Get started" });
const doneOn = async (page: Page) =>
  (await card(page).getByRole("listitem").allTextContents())
    .filter((text) => text.startsWith("Done:"))
    .map((text) => text.replace("Done: ", ""));

describeE2E("a new account's first steps", () => {
  const app = useApp({ token: TOKEN });

  /** The page of someone who just accepted an invite. */
  async function join(username: string, { width = 1280, locale = "en-US" } = {}) {
    const admin = await fetch(new URL("/api/session", app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json", origin: app.server.url.origin },
      body: JSON.stringify(TEST_OWNER),
    });
    const invited = await fetch(new URL("/api/invites", app.server.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: app.server.url.origin,
        cookie: admin.headers.getSetCookie()[0]!.split(";")[0]!,
      },
      body: JSON.stringify({ role_id: "member" }),
    });
    const { token } = (await invited.json()) as { token: string };
    const page = await (await app.context(width, locale)).newPage();
    await page.goto(`/invite#${token}`);
    await page.locator("input[autocomplete=username]").fill(username);
    await page.locator("input[type=password]").fill("a-long-enough-password");
    await page.locator("form button[type=submit]").click();
    await page.waitForURL((u) => u.pathname === "/");
    return page;
  }

  test("each step ticks itself off as it is taken, and the last one takes the card away", async () => {
    const page = await join("walker");
    await card(page).getByText("0 of 5 done").waitFor();
    // The boxes tick themselves, so none can be pressed or tabbed to.
    expect(
      await card(page)
        .locator("[data-slot=pad-checkbox]")
        .evaluateAll((boxes) =>
          boxes.map((box) => {
            (box as HTMLElement).focus();
            return document.activeElement === box;
          }),
        ),
    ).toEqual(Array(5).fill(false));
    expect(await violations(page)).toEqual([]);

    // The box is on the note the step names.
    await card(page).getByRole("link", { name: "Welcome to Scratchpad" }).click();
    await page.getByRole("checkbox", { name: "Tick this box" }).click();
    const home = page.getByRole("link", { name: "Home", exact: true });
    await home.click();
    await eventually(async () =>
      expect(await doneOn(page)).toEqual(["Tick a task", "Create or edit a note"]),
    );

    await card(page).getByRole("link", { name: "Try links" }).click();
    // The link in the text, not the note's place under Linked from.
    await page
      .getByRole("paragraph")
      .getByRole("button", { name: "Welcome to Scratchpad", exact: true })
      .click();
    await page.getByRole("checkbox", { name: "Tick this box" }).waitFor();
    await home.click();
    await eventually(async () => expect(await doneOn(page)).toContain("Follow a link"));

    await page.keyboard.press("Control+k");
    await page.keyboard.type("starter");
    await page.waitForURL(/q=starter/);
    await home.click();
    await card(page).getByText("4 of 5 done").waitFor();

    await card(page).getByRole("link", { name: "Try tags and properties" }).click();
    await page.getByPlaceholder("Title").waitFor();
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Tags", { exact: true }).fill("starter, mine");
    await page.keyboard.press("Tab");
    await home.click();
    await page.getByRole("region", { name: "Spaces" }).waitFor();
    await card(page).waitFor({ state: "detached" });
  });

  test("dismissed it stays closed, keeps the keyboard's place, and Settings shows it again", async () => {
    const page = await join("closer");
    await card(page).getByRole("button", { name: "Dismiss" }).click();
    await card(page).waitFor({ state: "detached" });
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Home");
    await page.reload();
    await page.getByRole("link", { name: "Getting Started" }).first().waitFor();
    expect(await card(page).count()).toBe(0);

    await page.goto("/settings");
    const settings = page.getByRole("region", { name: "Getting started" });
    await settings.getByRole("button", { name: "Show on Home" }).click();
    await settings.getByRole("button", { name: "Hide from Home" }).waitFor();
    expect(await violations(page)).toEqual([]);
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await card(page).waitFor();
  });

  test("Settings brings back a starter note that was deleted, and says when none is missing", async () => {
    const page = await join("deleter");
    await page.evaluate(async () => {
      const { notes } = await (await fetch("/api/onboarding")).json();
      await fetch(`/api/notes/${notes.find((n: { name: string }) => n.name === "links").id}`, {
        method: "DELETE",
      });
    });
    await page.goto("/");
    await card(page).getByText("Follow a link").waitFor();
    expect(await card(page).getByRole("link", { name: "Try links" }).count()).toBe(0);
    await page.goto("/settings");
    const add = page.getByRole("button", { name: "Add starter notes" });
    await add.click();
    await page.getByText("Added 1 starter note", { exact: true }).waitFor();
    await add.click();
    await page.getByText("Every starter note is there already.").waitFor();
  });

  test("the notes and the card are in the language the person signed up in", async () => {
    const page = await join("falante", { locale: "pt-BR" });
    const lista = page.getByRole("region", { name: "Primeiros passos" });
    await lista.getByText("0 de 5 feitos").waitFor();
    await lista.getByRole("link", { name: /Boas-vindas/ }).waitFor();
  });

  for (const width of [320, 721])
    test(`at ${width} px the card fits, each control with a name of its own`, async () => {
      const page = await join(`narrow${width}`, { width });
      await card(page).waitFor();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThan(1);
      expect(await card(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      const boxOf = async (l: ReturnType<typeof card>) => (await l.boundingBox())!;
      const count = await boxOf(card(page).getByText("0 of 5 done"));
      const guide = await boxOf(card(page).getByRole("link", { name: "Read the guide" }));
      expect(count.x + count.width <= guide.x || count.y + count.height <= guide.y).toBe(true);
      expect(await violations(page)).toEqual([]);
      expect(await sameNames(page)).toEqual([]);
    });
});
