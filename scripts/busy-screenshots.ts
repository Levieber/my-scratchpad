#!/usr/bin/env bun
// A busy workspace's screens (`bun run screenshots:busy`), into dist/busy-screenshots/ (ignored by
// git): what a change to a screen is looked at with before its pull request
// (.agents/skills/capture/SKILL.md), since a screen that holds six of something can still break under a
// hundred. Every page of the app and every layout of the notes is here, or says why not (`PAGE_SHOTS`).
// The workspace, and the options that size it, are scripts/busy-workspace.ts's:
//
//   bun run screenshots:busy [--notes=<n>] [--each=<n>] [--like=<shape>] [<name>...]
import { rmSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { fillWorkspace, SIZE_OPTIONS, SIZE_USAGE, sizeOf } from "@scripts/busy-workspace";
import type { Busy } from "@test/e2e/busy-seed";
import { openHistory, openPages, openRail, openSession, still } from "@test/e2e/steps";
import type { Page } from "playwright-core";

import { LAYOUT_KEYS } from "@/modules/views/domain/layouts";
import { type Page as AppPage, PAGES, sharePath } from "@/shared/domain/pages";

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

type Seeded = Busy & { sharedPath: string };

/**
 * A page whose list is waited for by `text`, which only a row of it has. The first row is brought to
 * the middle, since on a phone the account's navigation, or a form, fills the screen above it.
 */
const list = (page: AppPage, text: string | RegExp): Shot[] =>
  at([320, 1280], {
    name: page,
    path: PAGES[page],
    act: (p) =>
      p
        .getByText(text)
        .first()
        .evaluate((el) => el.scrollIntoView({ block: "center" })),
  });

/**
 * Every page of the app, with its pictures or why it has none. A new page doesn't compile until it is
 * here: give it what a year of use leaves on it (test/e2e/busy-account.ts) and a picture. Only one that
 * looks the same however much the app is used is left out.
 */
const PAGE_SHOTS: Record<AppPage, ((seeded: Seeded) => Shot[]) | { leftOut: string }> = {
  home: () => [
    ...at([390, 1280], {
      name: "home",
      path: "/",
      act: (page) =>
        page.getByRole("region", { name: "Recent" }).getByRole("listitem").first().waitFor(),
    }),
  ],
  notes: ({ hub, deep, above, board, swimlanes }) => {
    return [
      // Every layout there is, a later one too.
      ...LAYOUT_KEYS.flatMap((name) =>
        at([320, 1280], {
          name: `notes-${name}`,
          path: `/notes?layout=${name}`,
          act: async (page) => {
            // The tree has only its top pages in sight until one is opened.
            if (name === "pages") await openPages(notes(page), [hub.title]);
            else await notes(page).getByText(deep.title).first().waitFor();
          },
        }),
      ),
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
      ...at([320, 1280], {
        ...view("space-picker", board),
        act: async (page) => {
          await page.getByRole("button", { name: /^Space/ }).click();
          const find = page.getByRole("searchbox", { name: "Find a Space" });
          await find.waitFor();
          await still(find);
        },
      }),
      ...at([320, 1280], view("delivery-board", board)),
      ...at([320, 1280], view("swimlanes", swimlanes)),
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
  agents: () => [
    ...at([320, 1280, 1920], {
      name: "agents",
      path: "/agents",
      act: async (page) => {
        await openSession(page, "claude-code");
        await page.getByRole("figure").first().waitFor();
      },
    }),
  ],
  shared: () => list("shared", /^Shared: /),
  trash: () => list("trash", /^Deleted: /),
  account: { leftOut: "one person's name and password: nothing on it grows" },
  devices: () => list("devices", /Chrome/),
  apps: () => list("apps", /^App: /),
  tokens: () => list("tokens", /^Token: /),
  files: () => list("files", /^Garden \d+/),
  // One backup and no more: the server takes them hours apart.
  backups: () => list("backups", /^pad-/),
  members: () => list("members", /^Member: /),
  invites: () => list("invites", /^Used$/),
  roles: { leftOut: "the server's own roles, which nobody can add to" },
  settings: { leftOut: "this device's choices: nothing on it grows" },
  docs: { leftOut: "the same pages for everyone, however much the app is used" },
};

const allShots = (seeded: Seeded): Shot[] => [
  ...Object.values(PAGE_SHOTS).flatMap((shots) =>
    typeof shots === "function" ? shots(seeded) : [],
  ),
  // What a visitor sees, which is none of the app's pages.
  ...at([320, 1280], {
    name: "shared-note",
    path: seeded.sharedPath,
    act: (page) => page.getByRole("checkbox").first().waitFor(),
  }),
];

// `bun run screenshots:busy files trash` takes only the shots whose names start with one of those.
const { values, positionals: only } = parseArgs({
  args: process.argv.slice(2),
  options: SIZE_OPTIONS,
  allowPositionals: true,
});
const size = sizeOf(values);
if (!size) {
  console.error(`Usage: bun run screenshots:busy ${SIZE_USAGE} [<name>...]`);
  process.exit(2);
}

const scenario: Scenario<Seeded> = {
  signedIn: true,
  async seed(api, url) {
    const busy = await fillWorkspace(api, size, url);
    const { share } = await api("POST", `/api/notes/${busy.deep.id}/share`);
    return { ...busy, sharedPath: sharePath(share.token) };
  },
  shots: (seeded) => {
    const shots = allShots(seeded).filter(
      ({ name }) => !only.length || only.some((start) => name.startsWith(start)),
    );
    if (!shots.length) throw new Error(`No shot's name starts with ${only.join(" or ")}`);
    return shots;
  },
};

// Only this run's: a shot renamed since would otherwise stay, and pass for a new one.
rmSync(OUT, { recursive: true, force: true });
for (const file of await shoot(scenario, OUT)) console.log(file);
