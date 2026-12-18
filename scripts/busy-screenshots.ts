#!/usr/bin/env bun
// A busy workspace's screens (`bun run screenshots:busy`), into dist/busy-screenshots/ (ignored by
// git): what a change to the rail, a list, a toolbar, a header, a layout or Home is looked at with
// before its pull request (.agents/skills/screenshots/SKILL.md). A hundred notes rather than a tidy six, since that
// is where those break. The notes are test/e2e/busy-seed.ts's, as the busy tests' are.
import { rmSync } from "node:fs";
import { join } from "node:path";

import { type Busy, seedBusy } from "@test/e2e/busy-seed";
import { openHistory, openPages, openRail, openSession, still } from "@test/e2e/steps";
import type { Page } from "playwright-core";

import { type Scenario, type Shot, shoot } from "./screenshots";

const OUT = join(import.meta.dir, "..", "dist", "busy-screenshots");

const HEIGHTS: Record<number, number> = { 320: 568, 390: 844 };

/** `shot` at each of `widths`, named after them: `home-390`, `home-1280`. */
const at = (widths: number[], { name, ...shot }: Shot): Shot[] =>
  widths.map((width) => ({
    ...shot,
    name: `${name}-${width}`,
    width,
    height: HEIGHTS[width] ?? 800,
  }));

const notes = (page: Page) => page.getByRole("navigation", { name: "Notes" });

/** Each of `titles` opened in the rail, which is scrolled to the link named `seen`. */
const rail =
  (titles: readonly string[], seen: string) =>
  async (page: Page): Promise<void> => {
    const shown = await openRail(page);
    await openPages(shown, titles);
    await shown
      .getByRole("link", { name: seen, exact: true })
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    // Off the row that scrolled under it, which would be drawn as hovered.
    await page.mouse.move(0, 0);
  };

const view = (file: string, name: string): Shot => ({
  name: `notes-${file}`,
  path: `/notes?view=${encodeURIComponent(name)}`,
  act: (page) => notes(page).getByText("Fix the kitchen tap").waitFor(),
});

const note = (name: string, id: string, act: (page: Page) => Promise<void>): Shot => ({
  name,
  path: `/notes?note=${id}`,
  act,
});

const scenario: Scenario<Busy> = {
  seed: seedBusy,
  shots: ({ hub, deep, above, board, swimlanes }) => {
    const layout = (name: string): Shot => ({
      name: `notes-${name}`,
      path: `/notes?layout=${name}`,
      act: (page) => notes(page).getByText(deep.title).first().waitFor(),
    });

    return [
      ...at([390, 1280], {
        name: "rail-busy-page",
        path: "/notes",
        act: rail([hub.title], hub.title),
      }),
      ...at([390, 1280], {
        name: "rail-deep-page",
        path: "/notes",
        act: rail(above, above[1]!),
      }),
      ...at([390, 1280], {
        name: "rail-collapsed-views",
        path: "/notes",
        act: async (page) => {
          const shown = await openRail(page);
          await shown.getByRole("button", { name: "Views", exact: true }).click();
          await shown.getByRole("link", { name: hub.title, exact: true }).waitFor();
        },
      }),
      ...at([390, 1280], {
        name: "home",
        path: "/",
        act: (page) =>
          page.getByRole("region", { name: "Recent" }).getByRole("listitem").first().waitFor(),
      }),
      ...at([320, 1280], layout("list")),
      ...at([320, 1280], {
        ...view("space-picker", board),
        act: async (page) => {
          await page.getByRole("button", { name: /^Space/ }).click();
          const find = page.getByRole("searchbox", { name: "Find a Space" });
          await find.waitFor();
          await still(find);
        },
      }),
      ...at([320, 1280], layout("table")),
      ...at([320, 1280], view("board", board)),
      ...at([320, 1280], view("swimlanes", swimlanes)),
      ...at([320, 1280], {
        ...layout("pages"),
        act: (page) => openPages(notes(page), [hub.title]),
      }),
      ...at(
        [390, 721, 1280],
        note("deep-note", deep.id, async (page) => {
          await page.getByRole("navigation", { name: "Breadcrumb" }).getByText(hub.title).waitFor();
          await page.getByRole("tabpanel").getByRole("checkbox").first().waitFor();
        }),
      ),
      ...at(
        [390, 1280],
        note("hub-note", hub.id, async (page) => {
          for (const name of ["Subpages", "Linked from"])
            await page
              .getByRole("navigation", { name })
              .getByText(/^Show all/)
              .waitFor();
        }),
      ),
      ...at(
        [390, 1280],
        note("history", deep.id, async (page) => {
          await openHistory(page);
          await page.getByRole("figure", { name: "Changes to the text" }).waitFor();
        }),
      ),
      ...at([320, 1280, 1920], {
        name: "agents",
        path: "/agents",
        act: async (page) => {
          await openSession(page, "claude-code");
          await page.getByRole("figure").first().waitFor();
        },
      }),
      // The notices that stand over a busy list: a note the address names that is gone, and an
      // error nothing caught.
      ...at([390, 1280], {
        name: "notes-missing-note",
        path: "/notes?note=no-such-note",
        act: async (page) => {
          await page.locator("[data-slot=pad-missing-note]").waitFor();
          await notes(page).getByText(deep.title).first().waitFor();
        },
      }),
      ...at([390, 1280], {
        name: "notes-uncaught",
        path: "/notes",
        act: async (page) => {
          await notes(page).getByText(deep.title).first().waitFor();
          await page.evaluate(() =>
            setTimeout(() => {
              throw new Error("outside rendering");
            }),
          );
          await page.locator("[data-slot=pad-uncaught-notice]").waitFor();
        },
      }),
    ];
  },
};

// Only this run's: a shot renamed since would otherwise stay, and pass for a new one.
rmSync(OUT, { recursive: true, force: true });
for (const file of await shoot(scenario, OUT)) console.log(file);
