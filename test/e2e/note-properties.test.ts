// A note's properties in a drawer opened from the sheet's bar: each kind of value has its own input,
// and each change is an ordinary tag edit of the note. Plain tags stay in the tag field.
import { expect } from "bun:test";

import { describeE2E, eventually, test, type App, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const sheet = (page: Page) => page.locator('[data-slot="pad-note-sheet"]');
const trigger = (page: Page) => sheet(page).getByRole("button", { name: /^Properties/ });
const drawer = (page: Page) => page.getByRole("dialog", { name: "Properties" });
const rowsIn = (page: Page) => drawer(page).locator('[data-slot="pad-property"]');

async function openProperties(page: Page) {
  await trigger(page).click();
  await drawer(page).waitFor();
  // The drawer slides in: measure it once it has settled.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
}

async function waitForTags(app: App, id: string, ok: (tags: string[]) => boolean) {
  await eventually(async () => {
    const note = await app.api.get(id);
    expect(ok(note.tags)).toBe(true);
  });
}

async function pickType(page: Page, kind: string) {
  await drawer(page)
    .getByRole("button", { name: /^Type: / })
    .click();
  await page.getByRole("radio", { name: kind, exact: true }).click();
}

/** The long date a calendar day is named by, in the browser's own locale. */
const longDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeZone: "UTC" }).format(
    Date.parse(`${iso}T00:00:00Z`),
  );

/** Picks a day in whichever month an empty date field opened on, so the test holds in any month. */
async function pickDate(page: Page, property: string) {
  const cal = page.getByRole("dialog", { name: `${property}, calendar` });
  const focused = await cal.locator('[data-date][tabindex="0"]').getAttribute("data-date");
  expect(focused).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const iso = `${focused!.slice(0, 8)}20`;
  await cal.getByRole("button", { name: longDate(iso), exact: true }).click();
  return iso;
}

describeE2E("note properties", () => {
  const app = useApp();

  test("the properties open in a drawer, each with its own input, and edits change the note's tags", async () => {
    // Fresh names per run: a name the server already knows shows no type choice.
    const stamp = Date.now().toString(36);
    const due = `due-${stamp}`;
    const note = await app.api.create({
      title: "Lunch",
      body: "Ate out.",
      tags: ["amount:brl-42.50", "category:food", "urgent"],
    });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();

    // The sheet shows the button with the count; the rows are in the drawer.
    await trigger(page).waitFor();
    expect(await trigger(page).textContent()).toContain("2");
    expect(await sheet(page).getByRole("textbox", { name: "Tags" }).inputValue()).toBe("urgent");

    await openProperties(page);
    expect(await drawer(page).getByLabel("amount", { exact: true }).inputValue()).toBe("-42.50");
    expect(await drawer(page).getByLabel("category", { exact: true }).inputValue()).toBe("food");

    await drawer(page).getByLabel("category", { exact: true }).fill("rent");
    await waitForTags(app, note.id, (tags) => tags.includes("category:rent"));

    // A new property asks for its type, then gets a date picked from the calendar.
    await drawer(page).getByLabel("Property name", { exact: true }).fill(due);
    await pickType(page, "Date");
    await drawer(page).getByRole("button", { name: "Add", exact: true }).click();
    await drawer(page)
      .getByRole("button", { name: `${due}: no date, change` })
      .click();
    const picked = await pickDate(page, due);
    await waitForTags(app, note.id, (tags) => tags.includes(`${due}:${picked}`));

    // Removing a property removes its tag and keeps the plain ones.
    await drawer(page).getByRole("button", { name: "Remove category" }).click();
    await waitForTags(app, note.id, (tags) => !tags.some((t) => t.startsWith("category:")));

    // Escape closes the drawer, and focus goes back to the button that opened it. The page behind
    // is only reachable again once it has closed.
    await page.keyboard.press("Escape");
    await drawer(page).waitFor({ state: "detached" });
    expect(await sheet(page).getByRole("textbox", { name: "Tags" }).inputValue()).toBe("urgent");
    await eventually(async () =>
      expect(await trigger(page).evaluate((el) => el === document.activeElement)).toBe(true),
    );
    expect(await trigger(page).textContent()).toContain("2");
  });

  test("the calendar is at its full size from its first frame, so a press on a day is never lost", async () => {
    const note = await app.api.create({ title: "Due", body: "Body.", tags: ["due:2026-12-10"] });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();
    await openProperties(page);
    const { drawn, whole } = await page.evaluate(async () => {
      const day = new Promise<HTMLElement>((resolve) => {
        new MutationObserver((_, observer) => {
          const found = document.querySelector<HTMLElement>('[data-date="2026-12-20"]');
          if (!found) return;
          observer.disconnect();
          resolve(found);
        }).observe(document.body, { childList: true, subtree: true });
      });
      document.querySelector<HTMLElement>('[data-slot="pad-date-field"]')!.click();
      const el = await day;
      return { drawn: el.getBoundingClientRect().width, whole: el.offsetWidth };
    });
    expect(drawn).toBe(whole);
  });

  test("the currency picker and the value suggestions work inside the drawer", async () => {
    const stamp = Date.now().toString(36);
    const note = await app.api.create({
      title: `Money ${stamp}`,
      body: "Body.",
      tags: ["amount:brl-42.50", `place:cafe-${stamp}`],
    });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();
    await openProperties(page);

    await drawer(page)
      .getByRole("button", { name: /^amount currency/ })
      .click();
    await page.getByRole("searchbox", { name: "Find a currency" }).fill("eur");
    await page.getByRole("radio", { name: "EUR", exact: true }).click();
    await waitForTags(app, note.id, (tags) => tags.includes("amount:eur-42.50"));

    // The sign toggle flips a money property without leaving the decimal keypad.
    const sign = drawer(page).getByRole("button", { name: "amount negative" });
    expect(await sign.getAttribute("aria-pressed")).toBe("true");
    await sign.click();
    expect(await sign.getAttribute("aria-pressed")).toBe("false");
    await waitForTags(app, note.id, (tags) => tags.includes("amount:eur42.50"));

    // Typing in the text value offers the values other notes already use.
    await drawer(page).getByLabel("place", { exact: true }).fill("cafe");
    await page.getByRole("option", { name: `cafe-${stamp}`, exact: true }).waitFor();
  });

  test("combobox popups only open while focused, close immediately on focus switch, and inputs sync border/ring transitions", async () => {
    const stamp = Date.now().toString(36);
    await app.api.create({
      title: `Other ${stamp}`,
      body: "Body.",
      tags: [`category:food-${stamp}`, `place:cafe-${stamp}`, `priority-${stamp}:high`],
    });
    const note = await app.api.create({
      title: `Focus ${stamp}`,
      body: "Body.",
      tags: ["category:food", "place:cafe", "amount:usd-10"],
    });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();
    await openProperties(page);

    // Neither text field has focus on drawer open, so no combobox popup may be open.
    expect(await page.locator('[data-slot="pad-combobox-content"]').count()).toBe(0);

    // Input and InputGroup transition border-color together with box-shadow (no trailing ring).
    const transitions = await page.evaluate(() => {
      const input = document.querySelector<HTMLElement>('[data-slot="pad-input"]');
      const group = document.querySelector<HTMLElement>('[data-slot="pad-input-group"]');
      return [input, group].map((el) => {
        const s = el ? getComputedStyle(el) : null;
        return s ? { props: s.transitionProperty, durations: s.transitionDuration } : null;
      });
    });
    for (const t of transitions) {
      expect(t?.props).toContain("border-color");
      expect(t?.props).toContain("box-shadow");
    }

    // Focusing category opens its suggestions; switching focus to place closes category's immediately.
    const category = drawer(page).getByLabel("category", { exact: true });
    const place = drawer(page).getByLabel("place", { exact: true });
    const addName = drawer(page).getByLabel("Property name", { exact: true });

    await category.click();
    await page.getByRole("option", { name: `food-${stamp}`, exact: true }).waitFor();

    await place.click();
    await page
      .getByRole("option", { name: `food-${stamp}`, exact: true })
      .waitFor({ state: "detached", timeout: 1000 });
    await page.getByRole("option", { name: `cafe-${stamp}`, exact: true }).waitFor();

    // Typing in AddProperty opens its popup; clicking away closes it immediately with no lingering exit animation.
    await addName.fill("priority");
    await page.getByRole("option", { name: `priority-${stamp}`, exact: true }).waitFor();
    await category.click();
    await page
      .getByRole("option", { name: `priority-${stamp}`, exact: true })
      .waitFor({ state: "detached", timeout: 1000 });

    // Escape closes the open combobox popup without closing the Properties drawer.
    await page.getByRole("option", { name: `food-${stamp}`, exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page
      .locator('[data-slot="pad-combobox-content"]')
      .first()
      .waitFor({ state: "detached", timeout: 1000 });
    expect(await page.locator('[data-slot="pad-combobox-content"]').count()).toBe(0);
    expect(await drawer(page).isVisible()).toBe(true);

    // One picked from the list, too, leaves the next Escape to the drawer, and stays in the field.
    await category.fill(`food-${stamp}`.slice(0, -1));
    await page.getByRole("option", { name: `food-${stamp}`, exact: true }).waitFor();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await eventually(async () => expect(await category.inputValue()).toBe(`food-${stamp}`));
    await page.locator('[data-slot="pad-combobox-content"]').waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await drawer(page).waitFor({ state: "detached" });
  });

  test("calendar supports keyboard grid navigation and quick month/year switching", async () => {
    const stamp = Date.now().toString(36);
    const due = `due-${stamp}`;
    const note = await app.api.create({
      title: `Calendar ${stamp}`,
      body: "Body.",
      tags: [`${due}:2026-12-20`],
    });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();
    await openProperties(page);

    await drawer(page)
      .getByRole("button", { name: `${due}: ${longDate("2026-12-20")}, change` })
      .click();
    const cal = page.getByRole("dialog", { name: `${due}, calendar` });
    await cal.waitFor();

    // Focus the selected day and navigate via ArrowRight (+1d), ArrowDown (+7d), and PageUp (-1m).
    const day20 = cal.getByRole("button", { name: longDate("2026-12-20"), exact: true });
    await day20.focus();
    await page.keyboard.press("ArrowRight");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(
      longDate("2026-12-21"),
    );
    await page.keyboard.press("ArrowDown");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(
      longDate("2026-12-28"),
    );
    await page.keyboard.press("PageUp");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(
      longDate("2026-11-28"),
    );

    // Quick month/year switcher jumps straight to another month and year, then Enter selects a day.
    await cal.getByRole("button", { name: /November 2026/ }).click();
    await cal.getByRole("button", { name: "2026, choose year" }).click();
    await cal.getByRole("button", { name: "Next 12 years" }).click();
    await cal.getByRole("button", { name: "2028", exact: true }).click();
    await cal.getByRole("button", { name: /March 2028/ }).click();
    const mar15 = cal.getByRole("button", { name: longDate("2028-03-15"), exact: true });
    await mar15.focus();
    await page.keyboard.press("Enter");

    await waitForTags(app, note.id, (tags) => tags.includes(`${due}:2028-03-15`));
  });

  test("a new note keeps its rows and the field being typed in through its first save", async () => {
    // Fresh names per run: a name the server already knows shows no type choice.
    const stamp = Date.now().toString(36);
    const due = `due-${stamp}`;
    const cat = `cat-${stamp}`;
    const page = await app.open(1280, "/notes");
    await page.getByRole("button", { name: "New", exact: true }).click();
    await page.getByPlaceholder("Title").waitFor();
    await openProperties(page);
    await drawer(page).getByLabel("Property name", { exact: true }).fill(due);
    await pickType(page, "Date");
    await drawer(page).getByRole("button", { name: "Add", exact: true }).click();
    await drawer(page)
      .getByRole("button", { name: `${due}: no date, change` })
      .click();
    const picked = await pickDate(page, due);
    await drawer(page).getByLabel("Property name", { exact: true }).fill(cat);
    await pickType(page, "Text");
    await drawer(page).getByRole("button", { name: "Add", exact: true }).click();
    await drawer(page).getByLabel(cat, { exact: true }).fill("food");
    await page.keyboard.press("Escape");
    await drawer(page).waitFor({ state: "detached" });
    await page.getByPlaceholder("Title").fill("Groceries");
    await page.getByText("saved", { exact: true }).waitFor();
    await openProperties(page);
    expect(await drawer(page).getByLabel(cat, { exact: true }).inputValue()).toBe("food");
    expect(
      await drawer(page)
        .getByRole("button", { name: `${due}: ${longDate(picked)}, change` })
        .count(),
    ).toBe(1);
  });

  for (const mode of ["Read", "Write"])
    test(`at 320 px in ${mode}: the drawer fits the screen, with no sideways scroll, and the money preview stays on one line`, async () => {
      const note = await app.api.create({
        title: `Narrow ${mode}`,
        body: "Body.",
        tags: ["amount:brl-42.50", "category:food", "due:2026-12-20"],
      });
      const page = await app.open(320, `/?note=${note.id}`);
      await page.getByPlaceholder("Title").waitFor();
      await sheet(page).getByRole("tab", { name: mode }).click();
      await openProperties(page);
      const measured = await page.evaluate(() => {
        const preview = [...document.querySelectorAll("span")].find((el) =>
          /R\$42\.50/.test(el.textContent ?? ""),
        );
        return {
          page: document.documentElement.scrollWidth,
          drawer: document.querySelector('[data-slot="pad-drawer"]')!.getBoundingClientRect().right,
          previewHeight: preview ? preview.getBoundingClientRect().height : 0,
        };
      });
      expect(measured.page).toBeLessThanOrEqual(320);
      expect(measured.drawer).toBeLessThanOrEqual(320);
      expect(measured.previewHeight).toBeLessThanOrEqual(20);
    });

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ] as const)
    test(`a busy note lists all its properties in the drawer, at ${width}×${height}`, async () => {
      const tags = Array.from({ length: 14 }, (_, i) =>
        i % 3 === 0
          ? `amount${i}:usd-${i}`
          : i % 3 === 1
            ? `due${i}:2026-12-${String(i).padStart(2, "0")}`
            : `topic${i}:value-${i}`,
      );
      const note = await app.api.create({
        title: `Busy ${width}`,
        body: "Body text.\n\nA second line.",
        tags,
      });
      const page = await app.open(width, `/?note=${note.id}`);
      await page.getByPlaceholder("Title").waitFor();
      expect(await trigger(page).textContent()).toContain("14");
      await openProperties(page);
      expect(await rowsIn(page).count()).toBe(14);
      expect(await drawer(page).evaluate((d) => d.getBoundingClientRect().height)).toBeGreaterThan(
        height * 0.9,
      );
    });

  test("a Space's kind:space is a kind row, with the roles suggested and the name offered", async () => {
    const note = await app.api.create({
      title: "Garden",
      body: "",
      tags: ["kind:space", "plants"],
    });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();
    expect(await trigger(page).textContent()).toContain("1");
    expect(await sheet(page).getByRole("textbox", { name: "Tags" }).inputValue()).toBe("plants");

    await openProperties(page);
    expect(await rowsIn(page).count()).toBe(1);
    expect(await drawer(page).getByLabel("kind", { exact: true }).inputValue()).toBe("space");

    // Taking the row off is an ordinary tag edit: the note stops being a Space.
    await drawer(page).getByRole("button", { name: "Remove kind" }).click();
    await waitForTags(app, note.id, (tags) => !tags.includes("kind:space"));
    expect((await app.api.get(note.id)).space_id).toBeNull();

    // Add property offers kind by name.
    await drawer(page).getByLabel("Property name", { exact: true }).fill("ki");
    await page.getByRole("option", { name: "kind", exact: true }).waitFor();
  });

  test("a page of records shows kind:records as a kind row, with records among the roles to pick", async () => {
    const note = await app.api.create({ title: "Ledger", body: "", tags: ["kind:records"] });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();
    await openProperties(page);
    expect(await rowsIn(page).count()).toBe(1);
    expect(await drawer(page).getByLabel("kind", { exact: true }).inputValue()).toBe("records");

    // Changing it there is a tag edit: its notes come back into the lists.
    await drawer(page).getByRole("button", { name: "Remove kind" }).click();
    await waitForTags(app, note.id, (tags) => !tags.includes("kind:records"));
  });
});
