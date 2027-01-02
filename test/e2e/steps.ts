// What a test and a screenshot both do on a page, at any width. Imports nothing of bun:test, so a
// script can run it.
import type { Locator, Page } from "playwright-core";

/** The workspace rail: beside the page from `wide` up; on a phone, the drawer behind ☰. */
export const rail = (page: Page) => page.getByRole("complementary", { name: "Workspace" });

/** Waits out `l` sliding or fading in: measured before that ends, it is a few pixels off. */
export const still = (l: Locator) =>
  l.evaluate(async (el) => {
    for (let at: Element | null = el; at; at = at.parentElement)
      await Promise.all(at.getAnimations().map((a) => a.finished.catch(() => undefined)));
  });

/** Starts a note with the "New" button, and waits for it to be open. */
export async function newNote(page: Page) {
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByPlaceholder("Title").waitFor();
}

/**
 * Waits for a note to take the canvas. Its text is no sign of that: the list, there until the note
 * opens, shows the text too.
 */
export const noteOpened = (page: Page) =>
  page.getByRole("button", { name: "Back to list" }).waitFor();

/** A link drawn missing, by its text: its name goes on with what a click does. */
export const missingLink = (within: Page | Locator, text: string) =>
  within.getByRole("button", { name: `${text} (` });

/** The sign-in screen. */
export const signInScreen = (page: Page) =>
  page.getByRole("form", { name: "Sign in to Scratchpad" });

/** Fills in and sends the sign-in screen's form. */
export async function signIn(page: Page, password: string, username = "owner") {
  await signInScreen(page).getByLabel("Username").fill(username);
  await signInScreen(page).getByLabel("Password").fill(password);
  await signInScreen(page).getByRole("button", { name: "Sign in" }).click();
}

/** The workspace rail in sight and still: beside the page, or in the drawer it opens on a phone. */
export async function openRail(page: Page): Promise<Locator> {
  const shown = rail(page);
  const toggle = page.getByRole("button", { name: "Open navigation" });
  await shown.or(toggle).first().waitFor();
  if (await toggle.isVisible()) await toggle.click();
  await shown.waitFor();
  await still(shown);
  return shown;
}

/** What opens the pages a deep note's breadcrumbs hide. */
export const hiddenPages = (page: Page) =>
  page.getByRole("button", { name: "Hidden pages in path" });

/** Opens each page of `titles` in a tree of pages (the rail's, the Pages layout's), in order. */
export async function openPages(tree: Locator, titles: readonly string[]) {
  for (const title of titles)
    await tree
      .getByRole("button", { name: `Open the pages under "${title}"`, exact: true })
      .click();
}

/** Opens the open note's history: a button on a wide screen, in the "More actions" menu on a phone. */
export async function openHistory(page: Page) {
  await page.getByPlaceholder("Title").waitFor();
  const button = page.getByRole("button", { name: "History", exact: true });
  if (await button.isVisible()) await button.click();
  else {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "History" }).click();
  }
  await page.getByRole("region", { name: "History" }).getByRole("listitem").first().waitFor();
}

/** Opens the latest session of `author`'s changes on the Agents page. */
export async function openSession(page: Page, author: string) {
  await page
    .getByRole("button", { name: new RegExp(`^${author} `) })
    .first()
    .click();
  await page
    .getByRole("list", { name: `Changes by ${author}` })
    .first()
    .waitFor();
}

/** The notice that the server didn't answer what a screen reads, with its Retry. */
export const failedNotice = (page: Page) => page.locator("[data-slot=pad-failed-notice]");
