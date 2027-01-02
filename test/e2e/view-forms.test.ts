// The forms of saved views when the server is slow, fails or can't be reached: what was typed
// stays until it is saved, with why it wasn't, and goes once however often it is sent.
import { expect } from "bun:test";

import { signIn, signInScreen } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  goOffline,
  openView,
  saveViewDialog,
  test,
  useApp,
} from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
import type { Page, Route } from "playwright-core";

import type { View } from "@/shared/domain/domain";

const DOWN = { status: 500, json: { error: "internal", message: "boom" } };
const WHY = DOWN.json.message;
const UNREACHABLE = "Can't reach the server. Try again when you're online.";

/** Holds what is written to the views until `release`, which answers it or lets it through. */
async function holdWrites(page: Page) {
  const sent: Route[] = [];
  await page.route("**/api/views**", (route) =>
    route.request().method() === "GET" ? route.fallback() : void sent.push(route),
  );
  return {
    sent,
    release: (answer?: typeof DOWN) =>
      Promise.all(sent.splice(0).map((r) => (answer ? r.fulfill(answer) : r.continue()))),
    cut: () => Promise.all(sent.splice(0).map((r) => r.abort())),
  };
}

describeE2E("the forms of a saved view", () => {
  const app = useApp();

  const saved = async (id: string) =>
    (await app.call<View[]>("GET", "/api/views")).find((v) => v.id === id);
  // The rail is hidden from assistive technology, and so from a role, while a dialog is open.
  const inRail = (page: Page, name: string) =>
    page
      .getByRole("button", { name: `Options for the view "${name}"`, includeHidden: true })
      .waitFor({ state: "attached" });
  const openForm = async (page: Page, view: string, item: "Rename…" | "Change search…") => {
    await page.getByRole("button", { name: `Options for the view "${view}"` }).click();
    await page.getByRole("menuitem", { name: item }).click();
    return page.getByRole("dialog");
  };

  test("a rename the server fails keeps the name typed, says why, and goes through when sent again", async () => {
    const view = await app.api.saveView({ name: "Errands", query: "#errands" });
    const page = await app.open();
    const dialog = await openForm(page, "Errands", "Rename…");
    const field = dialog.getByRole("textbox", { name: "View name" });
    await field.fill("Errands in town");
    const held = await holdWrites(page);
    await field.press("Enter");
    const button = dialog.getByRole("button", { name: "Rename", exact: true });
    await eventually(async () => expect(await button.getAttribute("aria-busy")).toBe("true"));
    // Sent again by key and by pointer while it waits: still one request.
    await field.press("Enter");
    await button.click({ force: true });
    await eventually(() => expect(held.sent.length).toBe(1));
    await held.release(DOWN);

    await dialog.getByRole("alert").getByText(WHY).waitFor();
    expect(await field.inputValue()).toBe("Errands in town");
    expect(held.sent.length).toBe(0);
    await inRail(page, "Errands");

    await button.click();
    await eventually(() => expect(held.sent.length).toBe(1));
    await held.release();
    await dialog.waitFor({ state: "detached" });
    await inRail(page, "Errands in town");
    expect((await saved(view.id))?.name).toBe("Errands in town");
  });

  test("a search the server fails to change stays typed, and the screen stays on the saved one", async () => {
    const view = await app.api.saveView({ name: "Garden", query: "#garden", layout: "grid" });
    const page = await app.open();
    await openView(page, "Garden");
    const box = page.getByRole("combobox", { name: "Search", includeHidden: true });
    await eventually(async () => expect(await box.inputValue()).toBe("#garden"));
    const dialog = await openForm(page, "Garden", "Change search…");
    const field = dialog.getByRole("textbox", { name: "Search" });
    await field.fill("#garden -#done");
    const held = await holdWrites(page);
    await field.press("Enter");
    const button = dialog.getByRole("button", { name: "Save" });
    await eventually(async () => expect(await button.getAttribute("aria-busy")).toBe("true"));
    await field.press("Enter");
    await eventually(() => expect(held.sent.length).toBe(1));
    await held.release(DOWN);

    await dialog.getByRole("alert").getByText(WHY).waitFor();
    expect(await field.inputValue()).toBe("#garden -#done");
    expect(await box.inputValue()).toBe("#garden");

    await button.click();
    await eventually(() => expect(held.sent.length).toBe(1));
    await held.release();
    await dialog.waitFor({ state: "detached" });
    expect((await saved(view.id))?.query).toBe("#garden -#done");
    expect(await box.inputValue()).toBe("#garden -#done");
  });

  test("a change that got no answer: the screen follows the view if it happened, and the first search can be sent again", async () => {
    const view = await app.api.saveView({ name: "Trips", query: "#trips" });
    const page = await app.open();
    await page.clock.install();
    await openView(page, "Trips");
    const box = page.getByRole("combobox", { name: "Search", includeHidden: true });
    const boxHas = (q: string) => eventually(async () => expect(await box.inputValue()).toBe(q));
    await boxHas("#trips");
    const dialog = await openForm(page, "Trips", "Change search…");
    const field = dialog.getByRole("textbox", { name: "Search" });
    const held = await holdWrites(page);
    const send = async (typed: string) => {
      await field.fill(typed);
      await field.press("Enter");
      await eventually(() => expect(held.sent.length).toBe(1));
    };
    const noAnswer = async () => {
      await page.clock.fastForward(16_000);
      await dialog.getByRole("alert").getByText("may still have happened").waitFor();
      held.sent.splice(0);
    };

    await send("#trips -#done");
    // Typed while it waits, a correction would go with the dialog when it closes.
    expect(await field.isEditable()).toBe(false);
    await noAnswer();
    expect(await box.inputValue()).toBe("#trips");
    expect(await field.inputValue()).toBe("#trips -#done");

    await send("#trips #2031");
    await app.call("PATCH", `/api/views/${view.id}`, { query: "#trips #2031" });
    await noAnswer();
    await boxHas("#trips #2031");

    await send("#trips");
    await held.release();
    await dialog.waitFor({ state: "detached" });
    expect((await saved(view.id))?.query).toBe("#trips");
    await boxHas("#trips");
  });

  test("a form opened again for the same view before the first answer keeps what is typed in it, and the screen follows both", async () => {
    await app.api.saveView({ name: "Music", query: "#music" });
    const page = await app.open();
    await openView(page, "Music");
    const box = page.getByRole("combobox", { name: "Search", includeHidden: true });
    const boxHas = (q: string) => eventually(async () => expect(await box.inputValue()).toBe(q));
    await boxHas("#music");
    const held = await holdWrites(page);
    const dialog = page.getByRole("dialog");
    const field = dialog.getByRole("textbox", { name: "Search" });
    const sendAndLeave = async (typed: string, waiting: number) => {
      await openForm(page, "Music", "Change search…");
      await field.fill(typed);
      await field.press("Enter");
      await eventually(() => expect(held.sent.length).toBe(waiting));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
    };
    await sendAndLeave("#music #jazz", 1);
    await sendAndLeave("#music #rock", 2);
    await openForm(page, "Music", "Change search…");
    await field.fill("#music #folk");
    await held.sent.shift()!.continue();
    await boxHas("#music #jazz");
    await held.sent.shift()!.continue();
    await boxHas("#music #rock");
    expect(await field.inputValue()).toBe("#music #folk");
  });

  test("without a connection, each form stays with what was typed and says that the server can't be reached", async () => {
    await app.api.saveView({ name: "Recipes", query: "#recipes" });
    const page = await app.open();
    await page.getByRole("combobox", { name: "Search" }).fill("#soup");
    await inRail(page, "Recipes");
    await goOffline(page);
    const keeps = async (field: string, button: string, typed: string) => {
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("textbox", { name: field }).fill(typed);
      await dialog.getByRole("button", { name: button, exact: true }).click();
      await dialog.getByRole("alert").getByText(UNREACHABLE).waitFor();
      expect(await dialog.getByRole("textbox", { name: field }).inputValue()).toBe(typed);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
    };
    await openForm(page, "Recipes", "Rename…");
    await keeps("View name", "Rename", "Cooking");
    await openForm(page, "Recipes", "Change search…");
    await keeps("Search", "Save", "#recipes #quick");
    await saveViewDialog(page);
    await keeps("View name", "Save", "Soups");
  });

  test("a form closed while it is sent says in a toast that it failed, and leaves another view's form alone", async () => {
    await app.api.saveView({ name: "Films", query: "#films" });
    await app.api.saveView({ name: "Books", query: "#books" });
    const page = await app.open();
    const held = await holdWrites(page);
    const shown = page.locator("[data-sonner-toast]");
    const answers = [
      [() => held.release(DOWN), () => shown.getByText(WHY).waitFor()],
      [() => held.cut(), () => shown.getByText(UNREACHABLE).waitFor()],
      [() => held.release(), () => inRail(page, "Cinema")],
    ] as const;
    for (const [answer, told] of answers) {
      const films = await openForm(page, "Films", "Rename…");
      await films.getByRole("textbox", { name: "View name" }).fill("Cinema");
      await films.getByRole("button", { name: "Rename", exact: true }).click();
      await eventually(() => expect(held.sent.length).toBe(1));
      await page.keyboard.press("Escape");
      await films.waitFor({ state: "detached" });

      const books = await openForm(page, "Books", "Rename…");
      const field = books.getByRole("textbox", { name: "View name" });
      await field.fill("Reading");
      const button = books.getByRole("button", { name: "Rename", exact: true });
      expect(await button.getAttribute("aria-busy")).toBeNull();
      await answer();
      await told();
      expect(await field.inputValue()).toBe("Reading");
      expect(await books.getByRole("alert").count()).toBe(0);
      await page.keyboard.press("Escape");
      await books.waitFor({ state: "detached" });
    }
  });
});

describeE2E("the form of a saved view when the session ends", () => {
  const app = useApp({ token: "view-forms-token" });

  test("the sign-in screen takes its place, and it doesn't open again by itself after it", async () => {
    await app.api.saveView({ name: "Plants", query: "#plants" });
    const page = await app.open();
    await signIn(page, TEST_OWNER.password);
    const options = page.getByRole("button", { name: 'Options for the view "Plants"' });
    await options.click();
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    await page.getByRole("textbox", { name: "View name" }).fill("Flowers");
    const held = await holdWrites(page);
    await page.keyboard.press("Enter");
    await eventually(() => expect(held.sent.length).toBe(1));
    await held.release({ status: 401, json: { error: "unauthorized", message: "No session" } });
    await signInScreen(page).waitFor();
    await signIn(page, TEST_OWNER.password);
    // A role finds it only while no dialog is over the page.
    await options.waitFor();
    expect(await page.getByRole("dialog").count()).toBe(0);
  });
});
