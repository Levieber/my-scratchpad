// The backups of an account: the latest, the days that have one, and finding the one of a day.
import { expect } from "bun:test";

import { signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, eventually, test, useApp, violations } from "@test/e2e/support";
import { memoryBucket, TEST_OWNER } from "@test/support";
import type { Page } from "playwright-core";

import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";
import type { Backup } from "@/modules/data/domain/backups";
import { backupName, PREFIX, prunable } from "@/modules/data/server/backups";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const NOW = Date.now();
const ALL = Array.from({ length: 1460 }, (_, i): Backup => {
  const taken_at = new Date(NOW - 60_000 - i * 6 * HOUR).toISOString();
  return { name: backupName(taken_at, DEFAULT_OWNER_ID), taken_at, bytes: 2048 };
});
const DROPPED = new Set(prunable(ALL, NOW));
/** A year of them, as the server's own rule leaves it. */
const YEAR = ALL.filter((b) => !DROPPED.has(b));

describeE2E("the backups of an account", () => {
  const { bucket } = memoryBucket();
  const app = useApp({ token: "backups-page-token", bucket });
  const opened = async (
    width: number,
    prepare = async (_page: Page): Promise<unknown> => undefined,
  ) => {
    for (const b of YEAR) await bucket.write(PREFIX + b.name, new Uint8Array(b.bytes), "x/y");
    const page = await (await app.context(width)).newPage();
    await prepare(page);
    await page.goto("/account/backups");
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    return page;
  };
  const list = (page: Page) => page.getByRole("list", { name: "By day" });
  const rows = (page: Page) =>
    list(page)
      .getByRole("listitem")
      .filter({ hasText: /Download/ });
  const first = async (page: Page) => (await rows(page).first().innerText()).split("\n")[0]!;
  /** How a row calls the day that was `ago` days ago, and how the calendar's grid does. */
  const day = (ago: number) => {
    const d = new Date(NOW - ago * DAY);
    const iso = [d.getFullYear(), d.getMonth() + 1, d.getDate()]
      .map((n) => String(n).padStart(2, "0"))
      .join("-");
    return { iso, shown: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) };
  };
  const pick = async (page: Page, iso: string) => {
    await page.getByRole("button", { name: /^Go to a day/ }).click();
    const target = page.locator(`[data-date="${iso}"]`);
    for (let i = 0; i < 14 && !(await target.count()); i++)
      await page.getByRole("button", { name: "Previous month" }).click();
    await target.click();
  };

  test("each day has one Download, which asks for the time when there are several", async () => {
    const page = await opened(320);
    await rows(page).first().waitFor();
    expect(await rows(page).count()).toBe(7);
    const [saved] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Download the latest backup" }).click(),
    ]);
    expect(saved.suggestedFilename()).toMatch(/^pad-.*\.json\.gz$/);

    await rows(page)
      .nth(2)
      .getByRole("button", { name: /^Download a backup from/ })
      .click();
    const times = page.getByRole("menuitem");
    await times.first().waitFor();
    expect(await times.count()).toBeGreaterThan(2);
    expect(await violations(page)).toEqual([]);
    await page.keyboard.press("ArrowDown");
    const [picked] = await Promise.all([
      page.waitForEvent("download"),
      page.keyboard.press("Enter"),
    ]);
    expect(picked.suggestedFilename()).not.toBe(saved.suggestedFilename());
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  test("the pages turn by keyboard to the last day and back, and keep focus at the ends", async () => {
    const page = await opened(1280);
    const newer = page.getByRole("button", { name: "Newer" });
    const older = page.getByRole("button", { name: "Older" });
    await older.waitFor();
    const newest = await first(page);
    expect(await newer.getAttribute("aria-disabled")).toBe("true");
    await older.focus();
    const seen = new Set<string>();
    for (let i = 0; i < 20 && (await older.getAttribute("aria-disabled")) !== "true"; i++) {
      seen.add(await first(page));
      await page.keyboard.press("Enter");
      await eventually(async () => expect(seen.has(await first(page))).toBe(false));
    }
    expect(await older.evaluate((el) => el === document.activeElement)).toBe(true);
    const last = await first(page);
    await page.keyboard.press("Enter");
    expect(await first(page)).toBe(last);
    await newer.focus();
    for (let i = 0; i < 20 && (await newer.getAttribute("aria-disabled")) !== "true"; i++)
      await page.keyboard.press("Enter");
    expect(await first(page)).toBe(newest);
  });

  test("a chosen day opens its page, which says why an older day has only one", async () => {
    const page = await opened(320);
    await rows(page).first().waitFor();
    const daily = list(page).getByText("only the last backup of each day, in UTC, is kept");
    const monthly = list(page).getByText("only the last backup of each month, in UTC, is kept");

    await pick(page, day(3).iso);
    await eventually(async () => expect(await first(page)).toContain(day(3).shown));
    await rows(page)
      .first()
      .getByText(/backups$/)
      .waitFor();

    await pick(page, day(20).iso);
    await eventually(async () => expect(await first(page)).toContain(day(20).shown));
    expect([await daily.count(), await monthly.count()]).toEqual([1, 0]);
    expect(await page.getByText(/^No backup is kept/).count()).toBe(0);
    expect(
      await rows(page)
        .first()
        .getByRole("link", { name: /^Download/ })
        .count(),
    ).toBe(1);

    // Only the last of each month is left there, so a day before it has none.
    const month = new Date(NOW - 150 * DAY);
    const none = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-10`;
    await pick(page, none);
    await page.getByText(/^No backup is kept from .*\. These are the closest\.$/).waitFor();
    expect([await daily.count(), await monthly.count()]).toEqual([0, 1]);
    expect(await violations(page)).toEqual([]);

    await page.getByRole("button", { name: "Older" }).click();
    await page.getByText(/^No backup is kept/).waitFor({ state: "detached" });
  });

  /** Has the server answer with one backup on each of these days, at `hour` in UTC. */
  const only = (page: Page, days: string[], hour = "12") =>
    page.route("**/api/backups", (route) =>
      route.fulfill({
        json: {
          enabled: true,
          every_hours: 6,
          keep: "",
          backups: days.map((d) => {
            const taken_at = `${d}T${hour}:00:00.000Z`;
            return { name: backupName(taken_at, DEFAULT_OWNER_ID), taken_at, bytes: 1 };
          }),
        },
      }),
    );

  test("days that fit in one page can still be reached after the calendar skipped them", async () => {
    const recent = [day(0).iso, day(1).iso, day(2).iso];
    const page = await opened(320, (p) => only(p, recent));
    await eventually(async () => expect(await rows(page).count()).toBe(3));
    expect(await page.getByRole("button", { name: "Newer" }).count()).toBe(0);
    await pick(page, day(2).iso);
    await eventually(async () => expect(await rows(page).count()).toBe(1));
    const newer = page.getByRole("button", { name: "Newer" });
    await newer.focus();
    await page.keyboard.press("Enter");
    await eventually(async () => expect(await rows(page).count()).toBe(3));
    // It stays while the list is this short, or whoever pressed it would lose their place.
    expect(await newer.evaluate((el) => el === document.activeElement)).toBe(true);
  });

  test("the list, its times and the calendar go by the zone chosen in Settings", async () => {
    // Late on December 31 in São Paulo, and already January 1 in UTC, where the browser is.
    const page = await opened(320, async (p) => {
      await p.addInitScript(() => localStorage.setItem("pad-time-zone", "America/Sao_Paulo"));
      await p.clock.setFixedTime("2027-01-01T02:00:00.000Z");
      await only(p, ["2027-01-01"], "01");
    });
    await rows(page).first().getByText("Today").waitFor();
    const row = await rows(page).first().innerText();
    expect(row).toContain("10:00");
    // What the server calls it, since it is by that day that it keeps one.
    expect(row).toMatch(/Jan 1, 1:00\sAM UTC/);
    await page.getByRole("button", { name: /^Go to a day/ }).click();
    const opensOn = page.locator('[data-date][tabindex="0"]');
    await opensOn.waitFor();
    expect(await opensOn.getAttribute("data-date")).toBe("2026-12-31");
  });
});
