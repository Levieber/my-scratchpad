#!/usr/bin/env bun
// The README's screenshots (`bun run build:screenshots`), into docs/images/. Committed, and drawn on
// a day of their own, so a run changes only the pictures of screens that look different: look at
// those before committing. The notes are made up, and written by a person and two agents, as the
// scratchpad is used.
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { openPages, openRail, openSession } from "@test/e2e/steps";
import type { Api } from "@test/support";
import type { Page } from "playwright-core";

import type { Origin } from "@/modules/access/domain/author";

import { lookDifferent } from "./pictures";
import { type Scenario, type Shot, shoot } from "./screenshots";

const OUT = join(import.meta.dir, "..", "docs", "images");

type Note = { id: string; updated_at: string };

/** Who wrote it, and through what: two agents, each by the program and model it runs. */
type Writer = readonly [author: string, origin?: Partial<Origin>];
const PERSON: Writer = ["human", { client: "pwa" }];
const CLAUDE: Writer = [
  "claude",
  { client: "mcp", caller: "claude-code", model: "claude-opus-5-5" },
];
const CODEX: Writer = ["codex", { client: "pad", caller: "codex", model: "gpt-5.5" }];

// Three days before the launch the notes plan. Deadlines are days from it.
const NOW = "2026-12-01T15:00:00Z";
const due = (days: number) =>
  new Date(Date.parse(NOW) + days * 86_400_000).toISOString().slice(0, 10);

async function seed(api: Api) {
  const note = (body: string, tags: string[] = [], extra: object = {}, by = PERSON) =>
    api<Note>("POST", "/api/notes", { body, tags, ...extra }, ...by);

  await note(
    "# Reading list\n\n- Designing Data-Intensive Applications\n- The Pragmatic Programmer",
    ["books", "reference"],
  );
  await note("# Groceries\n\n- [x] Coffee\n- [ ] Lemons\n- [ ] Oat milk", ["home"]);
  await note(
    "# Effect patterns\n\nPrefer `Effect.fn` for traced functions; keep services small.",
    ["effect", "reference"],
    {},
    CLAUDE,
  );

  for (const [title, status, days, by] of [
    ["Write the announcement post", "doing", 2, CLAUDE],
    ["Record a two-minute demo", "todo", 12],
    ["Email the beta testers", "todo", 9],
    ["Fix the onboarding bug", "doing", -2],
    ["Update the docs site", "done", -6],
    ["Set up the status page", "done", -4],
  ] as const)
    await note(`# ${title}`, ["launch", `status:${status}`, `due:${due(days)}`], {}, by);

  const plan = await note(
    '# Launch plan\n\nShip the public beta on **December 4**. Owner: me; agents keep the notes below current.\n\n## Checklist\n\n- [x] Freeze features\n- [ ] Draft the [[Release notes]]\n- [ ] Final pass on pricing\n- [ ] Announce\n\n## In progress\n\n```pad-view\nquery = "#status:doing"\nproperties = ["due"]\n\n[[highlight]]\nwhen = "due<today"\ntone = "danger"\nlabel = "overdue"\n\n[[highlight]]\nwhen = "due<=3d"\ntone = "warning"\nlabel = "due soon"\n```',
    ["launch", "project", "due:2026-12-04", "budget:usd1200"],
  );
  const notes = await note(
    "# Release notes\n\n## Beta 0.9\n\n- **Share links**: send a read-only link to anyone, no account needed.\n- **Boards**: group a search into columns by tag.\n- Faster search on large scratchpads.\n\nWhat testers asked for is in [[Beta feedback]]; the logos are in [[Press kit]].\n\n_Drafted from the merged pull requests._",
    ["launch"],
    { parent_id: plan.id },
    CLAUDE,
  );
  await note(
    "# Beta feedback\n\n- 14 testers, 9 replied\n- Most asked for: offline on phones ✅\n- Confusing: where a deleted note goes\n\nTracked in [[Launch plan]].",
    ["launch"],
    { parent_id: plan.id },
    CODEX,
  );
  const kit = await note("# Press kit\n\nScreenshots, logos and the one-line pitch.", ["launch"], {
    parent_id: plan.id,
  });
  await note("# Logos\n\nSVG and PNG, light and dark.", ["launch"], { parent_id: kit.id });

  // An agent ticks what it finished: a revision of its own, which History shows as a diff.
  await api(
    "PATCH",
    `/api/notes/${plan.id}`,
    {
      body: (await api<{ body: string }>("GET", `/api/notes/${plan.id}`)).body.replace(
        "- [ ] Draft",
        "- [x] Draft",
      ),
    },
    ...CLAUDE,
  );

  await api("PUT", `/api/pins/${plan.id}`);
  await api("POST", "/api/views", {
    name: "Launch board",
    query: "#launch",
    layout: "board",
    options: {
      groupBy: {
        by: "prefix",
        prefix: "status:",
        columns: ["todo", "doing", "done"],
        hideNone: true,
      },
      properties: ["due"],
      highlight: [
        { when: "due<today", tone: "danger", label: "overdue" },
        { when: "due<=3d", tone: "warning", label: "due soon" },
      ],
    },
  });
  const { share } = await api<{ share: { path: string } }>("POST", `/api/notes/${notes.id}/share`);
  return { plan: plan.id, shared: share.path };
}

/** A note with a photo, which only a browser can draw from its SVG, and a PDF. */
async function openTrip(page: Page) {
  const svg = await Bun.file(join(import.meta.dir, "readme-photo.svg")).text();
  const photo = await page.evaluate(async (drawing) => {
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(drawing)}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    return canvas.toDataURL().split(",")[1]!;
  }, svg);
  const post = async (path: string, data: Buffer | object) =>
    (await (await page.request.post(path, { data })).json()) as { id: string; url: string };
  const tram = await post("/api/files?name=tram-28.png", Buffer.from(photo, "base64"));
  const plan = await post("/api/files?name=itinerary.pdf", Buffer.alloc(2_400_000));
  const { id } = await post("/api/notes", {
    title: "Weekend in Lisbon",
    tags: ["travel"],
    body: `Start early at Santa Luzia, before the tour buses arrive.\n\n![Tram 28 climbing to Alfama](${tram.url})\n\n[itinerary.pdf](${plan.url})\n\n- [x] Book the train\n- [ ] Buy the 24-hour tram ticket`,
  });
  await page.goto(`/notes?note=${id}`);
  await page.waitForFunction(
    () => document.querySelector<HTMLImageElement>("img[alt^='Tram 28']")?.naturalWidth,
  );
  await page.getByText("Preview").waitFor();
  await page.mouse.move(640, 0);
}

/** Waits until the open note's Read view has drawn `text`. */
const reads = (text: string) => (page: Page) =>
  page.getByRole("tabpanel").getByText(text, { exact: true }).first().waitFor();

const scenario: Scenario<Awaited<ReturnType<typeof seed>>> = {
  now: NOW,
  seed,
  shots: ({ plan, shared }): Shot[] => {
    const openPlan = {
      path: `/notes?note=${plan}`,
      act: (page: Page) =>
        page
          .getByRole("region", { name: /Embedded view/ })
          .getByText("Fix the onboarding bug")
          .waitFor(),
    };
    // The same beside the rail, its page open onto those under it.
    const app = {
      ...openPlan,
      act: async (page: Page) => {
        await openPlan.act(page);
        const shown = await openRail(page);
        await openPages(shown, ["Launch plan"]);
        await shown.getByRole("link", { name: "Release notes", exact: true }).waitFor();
        // Off the control just clicked, which would be drawn as hovered.
        await page.mouse.move(640, 0);
      },
    };
    // Shown about 420 px wide in the README's gallery: twice the pixels would only weigh more.
    const gallery = { scale: 1 };
    // What an agent changed in a session, open to its edit's diff.
    const agents = {
      ...gallery,
      path: "/agents",
      act: async (page: Page) => {
        await openSession(page, "claude");
        await page.getByRole("figure").first().waitFor();
        await page.mouse.move(640, 0);
      },
    };
    return [
      { name: "app", ...app },
      { name: "app-dark", ...app, dark: true },
      {
        name: "pages",
        ...gallery,
        path: "/notes?layout=pages",
        height: 720,
        act: async (page) => {
          const tree = page.getByRole("navigation", { name: "Notes" });
          await openPages(tree, ["Launch plan", "Press kit"]);
          await tree.getByText("Logos", { exact: true }).waitFor();
          await page.mouse.move(640, 0);
        },
      },
      {
        name: "history",
        ...gallery,
        path: `/notes?note=${plan}`,
        height: 640,
        act: async (page) => {
          await reads("Freeze features")(page);
          await page.getByRole("button", { name: "History", exact: true }).click();
          await page
            .getByRole("region", { name: "History" })
            .getByText("via mcp · claude-code")
            .first()
            .waitFor();
          await page.getByRole("figure", { name: "Changes to the text" }).waitFor();
        },
      },
      {
        name: "board",
        ...gallery,
        path: "/notes?q=%23launch&layout=board",
        height: 600,
        act: (page) => page.getByText("Set up the status page").waitFor(),
      },
      { name: "agents", ...agents, height: 720 },
      { name: "agents-phone", ...agents, width: 390, height: 844 },
      { name: "phone", ...openPlan, width: 390, height: 844, scale: 1 },
      {
        name: "shared",
        path: shared,
        width: 390,
        height: 640,
        scale: 1,
        act: (page) => page.getByRole("heading", { name: "Release notes" }).waitFor(),
      },
      // Last: its note would show in the lists of the others.
      { name: "files", ...gallery, path: "/notes", height: 900, act: openTrip },
    ];
  },
};

const fresh = mkdtempSync(join(tmpdir(), "pad-readme-"));
try {
  const drawn = await shoot(scenario, fresh);
  const pairs = drawn.map((file) => [join(OUT, basename(file)), file] as const);
  const different = await lookDifferent(pairs);
  const changed = pairs.filter((_, i) => different[i]);
  for (const [was, is] of changed) copyFileSync(is, was);
  const names = changed.map(([was]) => basename(was)).join(", ");
  console.log(names ? `Changed, to look at: ${names}` : "No picture changed");
} finally {
  rmSync(fresh, { recursive: true, force: true });
}
