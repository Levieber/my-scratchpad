#!/usr/bin/env bun
// The README's screenshots (`bun run build:screenshots`), into docs/images/. Committed: run it
// again when the PWA's look changes, and look at what changed before committing. The notes are
// made up, and written by a person and two agents, as the scratchpad is used.
import { join } from "node:path";

import type { Api } from "@test/support";
import type { Page } from "playwright-core";

import { type Scenario, type Shot, shoot } from "./screenshots";

const OUT = join(import.meta.dir, "..", "docs", "images");

type Note = { id: string; updated_at: string };

async function seed(api: Api) {
  const note = (body: string, tags: string[] = [], extra: object = {}, author = "human") =>
    api<Note>("POST", "/api/notes", { body, tags, ...extra }, author);

  await note(
    "# Reading list\n\n- Designing Data-Intensive Applications\n- The Pragmatic Programmer",
    ["books"],
    { kind: "reference" },
  );
  await note("# Groceries\n\n- [x] Coffee\n- [ ] Lemons\n- [ ] Oat milk", ["home"]);
  await note(
    "# Effect patterns\n\nPrefer `Effect.fn` for traced functions; keep services small.",
    ["effect", "checklist"],
    { kind: "reference" },
    "claude-code",
  );

  for (const [title, status] of [
    ["Write the announcement post", "doing"],
    ["Record a two-minute demo", "todo"],
    ["Email the beta testers", "todo"],
    ["Fix the onboarding bug", "doing"],
    ["Update the docs site", "done"],
    ["Set up the status page", "done"],
  ] as const)
    await note(`# ${title}`, ["launch", `status:${status}`]);

  const plan = await note(
    "# Launch plan\n\nShip the public beta on **December 4**. Owner: me; agents keep the notes below current.\n\n## Checklist\n\n- [x] Freeze features\n- [ ] Draft the [[Release notes]]\n- [ ] Final pass on pricing\n- [ ] Announce\n\n## In progress\n\n```pad-view\nquery: #status:doing\n```",
    ["launch", "project"],
  );
  const notes = await note(
    "# Release notes\n\n## Beta 0.9\n\n- **Share links**: send a read-only link to anyone, no account needed.\n- **Boards**: group a search into columns by tag.\n- Faster search on large scratchpads.\n\nWhat testers asked for is in [[Beta feedback]]; the logos are in [[Press kit]].\n\n_Drafted from the merged pull requests._",
    ["launch"],
    { parent_id: plan.id },
    "claude-code",
  );
  await note(
    "# Beta feedback\n\n- 14 testers, 9 replied\n- Most asked for: offline on phones ✅\n- Confusing: the Reference toggle\n\nTracked in [[Launch plan]].",
    ["launch"],
    { parent_id: plan.id },
    "claude",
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
    "claude-code",
  );

  await api("PUT", `/api/pins/${plan.id}`);
  await api("POST", "/api/views", {
    name: "Launch board",
    query: "#launch",
    layout: "board",
    options: { groupBy: { by: "prefix", prefix: "status:", columns: ["todo", "doing", "done"] } },
  });
  const { share } = await api<{ share: { path: string } }>("POST", `/api/notes/${notes.id}/share`);
  return { plan: plan.id, notes: notes.id, shared: share.path };
}

/** Waits until the open note's Read view has drawn `text`. */
const reads = (text: string) => (page: Page) =>
  page.getByRole("tabpanel").getByText(text, { exact: true }).first().waitFor();

const scenario: Scenario<Awaited<ReturnType<typeof seed>>> = {
  seed,
  shots: ({ plan, notes, shared }): Shot[] => {
    const openPlan = {
      path: `/?note=${plan}`,
      act: (page: Page) =>
        page
          .getByRole("region", { name: /Embedded view/ })
          .getByText("Fix the onboarding bug")
          .waitFor(),
    };
    // Shown about 420 px wide in the README's gallery: twice the pixels would only weigh more.
    const gallery = { scale: 1 };
    return [
      { name: "app", ...openPlan },
      { name: "app-dark", ...openPlan, dark: true },
      {
        name: "pages",
        ...gallery,
        path: `/?layout=pages&note=${notes}`,
        height: 640,
        act: async (page) => {
          const tree = page.getByRole("list", { name: "Pages" });
          await tree.getByText("Launch plan").waitFor();
          for (const title of ["Launch plan", "Press kit"]) {
            const open = tree.getByRole("button", { name: `Open the pages under "${title}"` });
            if (await open.count()) await open.click();
            await tree.getByRole("button", { name: `Close the pages under "${title}"` }).waitFor();
          }
          await tree.getByText("Logos").waitFor();
          await reads("Beta 0.9")(page);
        },
      },
      {
        name: "links",
        ...gallery,
        path: `/?note=${notes}`,
        height: 560,
        // Following `[[Beta feedback]]` from the release notes: where a link leads, and what links
        // back, with the list put away.
        act: async (page) => {
          await page.getByRole("tabpanel").getByRole("button", { name: "Beta feedback" }).click();
          await page
            .getByRole("navigation", { name: "Linked from" })
            .getByText("Release notes")
            .waitFor();
          await page.getByRole("button", { name: "Hide note list" }).click();
          await page.getByRole("tabpanel").getByRole("button", { name: "Launch plan" }).waitFor();
        },
      },
      {
        name: "history",
        ...gallery,
        path: `/?note=${plan}`,
        height: 640,
        act: async (page) => {
          await reads("Freeze features")(page);
          await page.getByRole("button", { name: "History", exact: true }).click();
          await page
            .getByRole("region", { name: "History" })
            .getByText("claude-code")
            .first()
            .waitFor();
          await page.getByRole("figure", { name: "Changes to the text" }).waitFor();
        },
      },
      {
        name: "board",
        ...gallery,
        path: "/?q=%23launch&layout=board",
        height: 680,
        act: (page) => page.getByText("Set up the status page").waitFor(),
      },
      { name: "phone", ...openPlan, width: 390, height: 844, scale: 1 },
      {
        name: "shared",
        path: shared,
        width: 390,
        height: 640,
        scale: 1,
        act: (page) => page.getByRole("heading", { name: "Release notes" }).waitFor(),
      },
    ];
  },
};

for (const file of await shoot(scenario, OUT)) console.log(file);
