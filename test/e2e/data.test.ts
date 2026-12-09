// What is typed reaches the server, whatever happens to the connection or the tab, and whatever
// an agent writes meanwhile.
import { expect, test } from "bun:test";

import { describeE2E, eventually, openNote, rail, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { Note } from "@/shared/domain";

const BODY = "Write anything. Markdown welcome.";

/** Measures the rail footer's pending line (when shown) and its status/version/theme row. */
const footerLayout = (page: Page) =>
  rail(page)
    .locator("footer")
    .evaluate((footer) => {
      const rect = footer.getBoundingClientRect();
      const outputs = [...footer.querySelectorAll("output")];
      const theme = footer.querySelector('[role="radiogroup"]');
      const row = theme?.parentElement ?? null;
      const items = row ? [...row.children].map((el) => el.getBoundingClientRect()) : [];
      const pending = outputs.find((o) => o.textContent?.includes("to sync"));
      return {
        height: Math.round(rect.height),
        right: rect.right,
        pending: pending ? pending.getBoundingClientRect() : null,
        items: items.map((r) => ({ top: r.top, bottom: r.bottom, right: r.right })),
      };
    });

/** Every item on the footer's bottom row shares one horizontal line inside the rail. */
const expectSingleRow = (layout: Awaited<ReturnType<typeof footerLayout>>) => {
  expect(layout.items.length).toBeGreaterThanOrEqual(2);
  const centers = layout.items.map((r) => (r.top + r.bottom) / 2);
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(4);
  for (const r of layout.items) expect(r.right).toBeLessThanOrEqual(layout.right + 1);
  if (layout.pending) {
    const rowTop = Math.min(...layout.items.map((r) => r.top));
    expect(layout.pending.bottom).toBeLessThanOrEqual(rowTop + 1);
    expect(layout.pending.right).toBeLessThanOrEqual(layout.right + 1);
  }
};

/** The note with this body, once the server has it. */
const created = async (url: URL, body: string) => {
  const res = await fetch(new URL(`/api/notes?q=${encodeURIComponent(body)}`, url));
  const note = ((await res.json()) as Note[]).find((n) => n.body === body);
  if (!note) throw new Error(`no note "${body}" on the server yet`);
  return note;
};

describeE2E("edits are never lost", () => {
  const app = useApp();

  test("written offline, sent when the connection returns", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "New", exact: true }).click();

    await context.setOffline(true);
    await page.getByPlaceholder(BODY).fill("offline thoughts");
    await page.getByText("saved on this device").waitFor();
    expect(await page.getByText("1 change to sync").count()).toBe(1);
    expectSingleRow(await footerLayout(page));

    await context.setOffline(false);
    await eventually(() => created(app.server.url, "offline thoughts"), 10_000);
    await page.getByText("1 change to sync").waitFor({ state: "detached" });
  }, 20_000);

  test("saving online neither flashes the rail footer nor wraps its row when a slow save surfaces", async () => {
    const note = await app.api.create({ title: "Steady footer", body: "start" });
    const page = await app.open(1280);
    await openNote(page, "Steady footer");
    await page.getByRole("tab", { name: "Write" }).click();

    const idle = await footerLayout(page);
    expect(idle.pending).toBeNull();
    expectSingleRow(idle);

    // Hold each PATCH until the test releases it, simulating first a routine save, then a slow one.
    let release!: () => void;
    let arrived!: () => void;
    let inFlight = new Promise<void>((r) => {
      arrived = r;
    });
    await page.route(`**/api/notes/${note.id}`, async (route) => {
      if (route.request().method() !== "PATCH") {
        await route.continue();
        return;
      }
      arrived();
      await new Promise<void>((r) => {
        release = r;
      });
      await route.continue();
    });

    // Fast online save: editor says "saving…", rail footer stays quiet and unchanged in height.
    await page.getByPlaceholder(BODY).fill("start\nfast edit");
    await inFlight;
    await page.getByText("saving…").waitFor();
    const duringFast = await footerLayout(page);
    expect(duringFast.pending).toBeNull();
    expect(duringFast.height).toBe(idle.height);
    expectSingleRow(duringFast);
    release();
    await page.getByText("saved", { exact: true }).waitFor();

    // Slow online save (> 1 s): sync count surfaces on its own row above the intact status row.
    inFlight = new Promise<void>((r) => {
      arrived = r;
    });
    await page.getByPlaceholder(BODY).fill("start\nfast edit\nslow edit");
    await inFlight;
    await rail(page).getByText("1 change to sync").waitFor();
    const duringSlow = await footerLayout(page);
    expect(duringSlow.pending).not.toBeNull();
    expectSingleRow(duringSlow);
    release();
    await rail(page).getByText("1 change to sync").waitFor({ state: "detached" });
    expect((await footerLayout(page)).height).toBe(idle.height);
  }, 20_000);

  test("a tab closed while typing keeps the edit, and the next visit sends it", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "New", exact: true }).click();
    // Closed straight away: the 600 ms autosave never runs, only beforeunload does.
    await page.getByPlaceholder(BODY).fill("typed then closed");
    await page.close({ runBeforeUnload: true });

    const next = await context.newPage();
    await next.goto("/");
    await eventually(() => created(app.server.url, "typed then closed"), 10_000);
  }, 20_000);

  test("an agent appending while the note is open: both edits are kept", async () => {
    const note = await app.api.create({ body: "shared list\n- from the start" });
    const page = await app.open();
    await openNote(page, "shared list");
    await page.getByRole("tab", { name: "Write" }).click();

    // The agent's append lands between the editor's read and its save.
    let appended = false;
    await page.route(`**/api/notes/${note.id}`, async (route) => {
      if (route.request().method() === "PATCH" && !appended) {
        appended = true;
        await app.api.append(note.id, "- from the agent");
      }
      await route.continue();
    });
    await page.getByPlaceholder(BODY).fill("shared list\n- from the start\n- from the person");

    // Both added a line at the same spot: both lines are kept, with no conflict markers.
    await page.getByText("merged with changes made elsewhere").waitFor();
    const { body } = await app.api.get(note.id);
    expect(body).toBe("shared list\n- from the start\n- from the agent\n- from the person");
    expect(await page.getByPlaceholder(BODY).inputValue()).toBe(body);
  });
});
