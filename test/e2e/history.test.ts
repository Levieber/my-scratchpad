// A note's history in a real browser: what each revision changed (Diff), and each one whole as it
// was (Read), as a snapshot: nothing in it can be ticked, followed or run, and restoring one reads
// it once.
import { expect, test } from "bun:test";

import { describeE2E, eventually, holdNext, openNote, type App, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { Note } from "@/shared/domain";

const DRAFT = [
  "Ship the public beta; see [[Release notes]].",
  "",
  "- [x] Freeze features",
  "- [ ] Final pass on pricing",
  "",
  "```pad-view",
  "query: #launch",
  "layout: board",
  "```",
].join("\n");

/** Three revisions, newest first: "Shipped." (current), one with no text, the reference draft. */
async function launchPlan(app: App, title: string): Promise<Note> {
  const [note] = await Promise.all([
    app.api.create({
      title: `${title} (draft)`,
      body: DRAFT,
      tags: ["launch", "beta"],
      kind: "reference",
    }),
    // A note the embedded view would find today, so a live view would show it.
    app.api.create({ title: `${title} task`, body: "x", tags: ["launch"] }),
  ]);
  // Saves by one author close together are one revision: each change by someone else.
  await app.api.update(note.id, { title, body: "", tags: [], kind: "note" }, "human");
  return app.api.update(note.id, { body: "Shipped." }, "agent");
}

const historyButton = (page: Page) => page.getByRole("button", { name: "History", exact: true });
const history = (page: Page) => page.getByRole("region", { name: "History" });
/** The `n`th revision in the list, newest first. */
const revision = (page: Page, n: number) =>
  history(page).getByRole("listitem").nth(n).getByRole("button");
const tab = (page: Page, name: "Diff" | "Read") => history(page).getByRole("tab", { name });
const selected = async (page: Page, name: "Diff" | "Read") =>
  (await tab(page, name).getAttribute("aria-selected")) === "true";
const version = (page: Page) => history(page).getByRole("article", { name: "This version" });
const restoreButton = (page: Page) =>
  history(page).getByRole("button", { name: "Restore this version" });

/** Exact requests for one revision whole (not its diff, not the list). */
const REVISION = /\/api\/notes\/[^/]+\/revisions\/\d+$/;

/** The requests for a revision whole the page makes from now on. */
function watchRevisions(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (REVISION.test(new URL(r.url()).pathname)) asked.push(r.url());
  });
  return asked;
}

/** Opens the note's History, on its list of revisions. */
async function openHistory(page: Page, title: string) {
  await openNote(page, title);
  await historyButton(page).click();
  await history(page).getByRole("listitem").first().waitFor();
}

describeE2E("history", () => {
  const app = useApp();

  test("opens on Diff; Read shows each revision whole, as it was, and stays Read from one to the next", async () => {
    await launchPlan(app, "Launch plan");
    const page = await app.open();
    const asked = watchRevisions(page);
    await openHistory(page, "Launch plan");
    expect(await selected(page, "Diff")).toBe(true);
    // Diff-first, as before: nothing whole is asked for until Read is.
    await history(page).getByLabel("Changes to the text").waitFor();
    expect(asked).toEqual([]);

    await revision(page, 2).click();
    await tab(page, "Read").click();
    const draft = version(page);
    // Its own title, kind and tags, which the toolbar (the note today) no longer has.
    await draft.getByRole("heading", { name: "Launch plan (draft)" }).waitFor();
    await draft.getByText("Reference", { exact: true }).waitFor();
    await draft.getByText("#launch", { exact: true }).waitFor();
    await draft.getByText("#beta", { exact: true }).waitFor();
    // A snapshot: the boxes can't be ticked, the link doesn't leave History, the view isn't run.
    const box = draft.getByRole("checkbox", { name: "Freeze features" });
    expect(await box.getAttribute("aria-checked")).toBe("true");
    expect(await box.isDisabled()).toBe(true);
    await draft.getByText("Release notes").waitFor();
    expect(await draft.getByRole("button", { name: "Release notes" }).count()).toBe(0);
    expect(await draft.getByRole("link", { name: "Release notes" }).count()).toBe(0);
    await draft.getByText("query: #launch").waitFor();
    expect(await draft.getByRole("region", { name: /^Embedded view/ }).count()).toBe(0);
    expect(await draft.getByText("Launch plan task").count()).toBe(0);
    // The header stays: when, who, and the way back.
    await history(page)
      .getByText(/by agent/)
      .waitFor();
    await restoreButton(page).waitFor();

    // Another revision: still Read, now that one's content.
    await revision(page, 1).click();
    expect(await selected(page, "Read")).toBe(true);
    await version(page).getByText("This version had no text.").waitFor();
    await version(page).getByRole("heading", { name: "Launch plan", exact: true }).waitFor();
    expect(await version(page).getByText("Reference", { exact: true }).count()).toBe(0);
    expect(await version(page).getByText(/^#/).count()).toBe(0);

    await revision(page, 0).click();
    await version(page).getByText("Shipped.").waitFor();
    expect(await restoreButton(page).count()).toBe(0);

    // Back to Diff, and closing History forgets Read.
    await tab(page, "Diff").click();
    await history(page).getByLabel("Changes to the text").waitFor();
    await tab(page, "Read").click();
    await historyButton(page).click();
    await history(page).waitFor({ state: "detached" });
    await historyButton(page).click();
    await tab(page, "Diff").waitFor();
    expect(await selected(page, "Diff")).toBe(true);
  });

  test("restoring from Read uses the revision already read", async () => {
    const note = await launchPlan(app, "Restore plan");
    const page = await app.open();
    const asked = watchRevisions(page);
    await openHistory(page, "Restore plan");
    await revision(page, 2).click();
    await tab(page, "Read").click();
    await version(page).getByRole("heading", { name: "Restore plan (draft)" }).waitFor();

    await restoreButton(page).click();
    await history(page).waitFor({ state: "detached" });
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Restore plan (draft)");
    expect(asked).toHaveLength(1);
    await eventually(async () => {
      const saved = await app.api.get(note.id);
      expect(saved).toMatchObject({
        title: "Restore plan (draft)",
        body: DRAFT,
        tags: ["launch", "beta"],
        kind: "reference",
      });
    }, 10_000);
  });

  test("a revision read, then changed in place by its author's next save, is read again", async () => {
    const note = await launchPlan(app, "Folded plan");
    const page = await app.open();
    await openHistory(page, "Folded plan");
    await tab(page, "Read").click();
    await version(page).getByText("Shipped.").waitFor();
    await historyButton(page).click();
    await history(page).waitFor({ state: "detached" });

    // The same author within the window: folded into the revision just read, not a new one.
    await app.api.update(note.id, { body: "Shipped, and announced." }, "agent");
    await app.api.update(note.id, { body: "Retired." }, "human");
    await historyButton(page).click();
    // The list as it was shows first, while History asks again: the revision is chosen from the
    // new one, with "Retired." on top.
    await history(page).getByRole("listitem").nth(3).waitFor();
    await revision(page, 1).click();
    await tab(page, "Read").click();
    await version(page).getByText("Shipped, and announced.").waitFor();
    await restoreButton(page).click();
    await eventually(
      async () => expect((await app.api.get(note.id)).body).toBe("Shipped, and announced."),
      10_000,
    );
  });

  test("Read says it is loading, then why it can't show a revision offline", async () => {
    await launchPlan(app, "Offline plan");
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await openHistory(page, "Offline plan");
    await history(page).getByLabel("Changes to the text").waitFor();

    const held = await holdNext(page, REVISION);
    await tab(page, "Read").click();
    await held.started;
    await history(page).getByText("Loading this version…").waitFor();
    await held.release();
    await version(page).getByText("Shipped.").waitFor();

    await context.setOffline(true);
    await revision(page, 2).click();
    await history(page).getByText("History needs a connection.").waitFor();
    // The list and the switch stay, to pick another revision or go back to Diff.
    expect(await selected(page, "Read")).toBe(true);
    await revision(page, 0).click();
    await version(page).getByText("Shipped.").waitFor();
  });
});
