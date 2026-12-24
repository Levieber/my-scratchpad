// A note's history in a real browser: what each revision changed (Diff), the note with those
// changes marked (Changes), and each one whole as it was (Read), as a snapshot: nothing in it can be
// ticked, followed or run, and restoring one reads it once.
import { expect } from "bun:test";

import { openHistory as openShownHistory } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  holdNext,
  openNote,
  test,
  type App,
  useApp,
  violations,
} from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { Note } from "@/shared/domain/domain";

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
      tags: ["launch", "beta", "reference"],
    }),
    // A note the embedded view would find today, so a live view would show it.
    app.api.create({ title: `${title} task`, body: "x", tags: ["launch"] }),
  ]);
  // Saves by one author close together are one revision: each change by someone else.
  await app.api.update(note.id, { title, body: "", tags: [] }, "human");
  return app.api.update(note.id, { body: "Shipped." }, "agent");
}

const historyButton = (page: Page) => page.getByRole("button", { name: "History", exact: true });
const history = (page: Page) => page.getByRole("region", { name: "History" });
/** The `n`th revision in the list, newest first. */
const revision = (page: Page, n: number) =>
  history(page).getByRole("listitem").nth(n).getByRole("button");
type Tab = "Diff" | "Changes" | "Read";
const tab = (page: Page, name: Tab) => history(page).getByRole("tab", { name });
const selected = async (page: Page, name: Tab) =>
  (await tab(page, name).getAttribute("aria-selected")) === "true";
const version = (page: Page) => history(page).getByRole("article", { name: "This version" });
const changes = (page: Page) =>
  history(page).getByRole("article", { name: "Changes in this version" });
/** Text marked added, or struck as removed, in Changes. */
const inserted = (page: Page, text: string) =>
  changes(page).getByRole("insertion").getByText(text, { exact: true });
const deleted = (page: Page, text: string) =>
  changes(page).getByRole("deletion").getByText(text, { exact: true });
/** In History's header, beside its title: the one thing done there. */
const restoreButton = (page: Page) => page.getByRole("button", { name: "Restore this version" });
/** History is a page of its own: Back returns to the note. */
const backToNote = (page: Page) => page.getByRole("button", { name: "Back to note" });

const RELEASE = [
  "Ship the public beta.",
  "",
  "- [ ] Draft the release notes",
  "- [x] Freeze features",
  "",
  "```pad-view",
  "query: #launch",
  "```",
].join("\n");

/**
 * Three revisions, newest first: one that only added a tag, one that ticked an item, added one and
 * changed the title and tags, and the first, a reference.
 */
async function releasePlan(app: App, title: string): Promise<Note> {
  const note = await app.api.create({
    title: `${title} (draft)`,
    body: RELEASE,
    tags: ["launch", "beta", "reference"],
  });
  const ticked = RELEASE.replace("- [ ] Draft", "- [x] Draft").replace(
    "- [x] Freeze features",
    "- [x] Freeze features\n- [ ] Book the launch call",
  );
  await app.api.update(note.id, { title, body: ticked, tags: ["launch"] }, "human");
  return app.api.update(note.id, { tags: ["launch", "q3"] }, "agent");
}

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
  await openShownHistory(page);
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
    // Its own title and tags, which the toolbar (the note today) no longer has.
    await draft.getByRole("heading", { name: "Launch plan (draft)" }).waitFor();
    await draft.getByText("#reference", { exact: true }).waitFor();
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
    expect(await version(page).getByText(/^#/).count()).toBe(0);

    await revision(page, 0).click();
    await version(page).getByText("Shipped.").waitFor();
    expect(await restoreButton(page).count()).toBe(0);

    // Back to Diff, and closing History forgets Read.
    await tab(page, "Diff").click();
    await history(page).getByLabel("Changes to the text").waitFor();
    await tab(page, "Read").click();
    await backToNote(page).click();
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
        tags: ["launch", "beta", "reference"],
      });
    }, 10_000);
  });

  test("a revision read, then changed in place by its author's next save, is read again", async () => {
    const note = await launchPlan(app, "Folded plan");
    const page = await app.open();
    await openHistory(page, "Folded plan");
    await tab(page, "Read").click();
    await version(page).getByText("Shipped.").waitFor();
    await backToNote(page).click();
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
    await page.goto("/notes");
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

  test("Changes marks what each revision changed in the rendered note, and stays Changes from one to the next", async () => {
    await releasePlan(app, "Release plan");
    const page = await app.open();
    await openHistory(page, "Release plan");
    expect(await history(page).getByRole("tab").allTextContents()).toEqual([
      "Diff",
      "Changes",
      "Read",
    ]);
    expect(await selected(page, "Diff")).toBe(true);

    // The latest only added a tag.
    await tab(page, "Changes").click();
    await changes(page).getByText("The text didn't change.").waitFor();
    await inserted(page, "#q3").waitFor();
    expect(await changes(page).getByRole("deletion").count()).toBe(0);

    await revision(page, 1).click();
    expect(await selected(page, "Changes")).toBe(true);
    const marked = changes(page);
    // The header: the old title struck before the new one, #beta and #reference struck, #launch kept.
    await deleted(page, "Release plan (draft)").waitFor();
    await inserted(page, "Release plan").waitFor();
    await deleted(page, "#reference").waitFor();
    await deleted(page, "#beta").waitFor();
    await marked.getByText("#launch", { exact: true }).waitFor();
    expect(await inserted(page, "#launch").count()).toBe(0);
    // The tick: the unticked line struck, then the ticked one added; the new item added.
    const old = marked
      .getByRole("deletion")
      .getByRole("checkbox", { name: "Draft the release notes" });
    const now = marked
      .getByRole("insertion")
      .getByRole("checkbox", { name: "Draft the release notes" });
    expect(await old.getAttribute("aria-checked")).toBe("false");
    expect(await now.getAttribute("aria-checked")).toBe("true");
    const struck = await old
      .locator("xpath=ancestor::del[1]")
      .evaluate((el) => getComputedStyle(el).textDecorationLine);
    expect(struck).toContain("line-through");
    expect(
      await old.evaluate(
        (box, ticked) => !!(box.compareDocumentPosition(ticked) & Node.DOCUMENT_POSITION_FOLLOWING),
        await now.elementHandle(),
      ),
    ).toBe(true);
    await inserted(page, "Book the launch call").waitFor();
    // Unchanged lines plain; a snapshot, as in Read: boxes read-only, the view shown as code.
    const freeze = marked.getByRole("checkbox", { name: "Freeze features" });
    expect(await freeze.isDisabled()).toBe(true);
    expect(await inserted(page, "Freeze features").count()).toBe(0);
    expect(await deleted(page, "Freeze features").count()).toBe(0);
    await marked.getByText("query: #launch").waitFor();
    expect(await marked.getByRole("region", { name: /^Embedded view/ }).count()).toBe(0);

    // The first: every line added, nothing struck.
    await revision(page, 2).click();
    await inserted(page, "Ship the public beta.").waitFor();
    await inserted(page, "query: #launch").waitFor();
    await inserted(page, "Release plan (draft)").waitFor();
    expect(await changes(page).getByRole("deletion").count()).toBe(0);
    await history(page)
      .getByText(/created/)
      .waitFor();

    // Closing History forgets Changes.
    await backToNote(page).click();
    await history(page).waitFor({ state: "detached" });
    await historyButton(page).click();
    await tab(page, "Diff").waitFor();
    expect(await selected(page, "Diff")).toBe(true);
  });

  test("restoring from Changes uses the revision already read", async () => {
    const note = await releasePlan(app, "Restore release");
    const page = await app.open();
    const asked = watchRevisions(page);
    await openHistory(page, "Restore release");
    await revision(page, 1).click();
    await tab(page, "Changes").click();
    await inserted(page, "Book the launch call").waitFor();
    // This revision and the one before it.
    expect(asked).toHaveLength(2);

    await restoreButton(page).click();
    await history(page).waitFor({ state: "detached" });
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Restore release");
    expect(asked).toHaveLength(2);
    await eventually(async () => {
      const saved = await app.api.get(note.id);
      expect(saved).toMatchObject({ tags: ["launch"] });
      expect(saved.body).toContain("- [ ] Book the launch call");
    }, 10_000);
  });

  test("says where each revision was written from, when it is known", async () => {
    const note = await app.api.create({ title: "Where from", body: "one" });
    const long = "a-program-with-a-name-as-long-as-allowed";
    const append = (client: string, caller: string, model?: string) =>
      fetch(new URL(`/api/notes/${note.id}/append`, app.server.url), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-pad-author": "claude",
          "x-pad-client": client,
          "x-pad-caller": caller,
          ...(model && { "x-pad-model": model }),
        },
        body: JSON.stringify({ text: `from ${caller}` }),
      });
    await append("mcp", "claude-code", "claude-opus-5-5");
    await append(long, long);
    for (const width of [320, 1280]) {
      const page = await app.open(width);
      await openHistory(page, "Where from");
      await revision(page, 0).getByText(`via ${long} · ${long}`).waitFor();
      await revision(page, 1).getByText("claude", { exact: true }).waitFor();
      await revision(page, 1).getByText("via mcp · claude-code · claude-opus-5-5").waitFor();
      // A name is broken over two lines only when it is longer than one.
      const model = revision(page, 1).getByText("claude-opus-5-5", { exact: true });
      const { height, line } = await model.evaluate((name) => ({
        height: name.getBoundingClientRect().height,
        line: parseFloat(getComputedStyle(name).lineHeight),
      }));
      expect(height).toBeLessThan(line * 1.5);
      expect(await revision(page, 2).getByText("via").count()).toBe(0);
      await revision(page, 1).click();
      await history(page)
        .getByText(/ by claude via mcp · claude-code · claude-opus-5-5$/)
        .waitFor();
      expect(await violations(page)).toEqual([]);
    }
  });

  test("Changes says it is loading, then why it can't show a revision offline", async () => {
    await releasePlan(app, "Offline release");
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/notes");
    await openHistory(page, "Offline release");
    await history(page).getByText("The text didn't change.").waitFor();

    const held = await holdNext(page, REVISION);
    await tab(page, "Changes").click();
    await held.started;
    await history(page).getByText("Loading this version…").waitFor();
    await held.release();
    await changes(page).getByText("The text didn't change.").waitFor();

    await context.setOffline(true);
    await revision(page, 2).click();
    await history(page).getByText("History needs a connection.").waitFor();
    expect(await selected(page, "Changes")).toBe(true);
    await restoreButton(page).waitFor();
    await revision(page, 0).click();
    await changes(page).getByText("The text didn't change.").waitFor();
  });
});
