#!/usr/bin/env bun
// The README's screenshots (`bun run build:screenshots`), into docs/images/. Committed: run it
// again when the PWA's look changes, and look at what changed before committing. The notes are
// made up, and written by a person and two agents, as the scratchpad is used.
import { join } from "node:path";

import { type Api, type Scenario, shoot } from "./screenshots";

const OUT = join(import.meta.dir, "..", "docs", "images");

type Note = { id: string };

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
    "# Launch plan\n\nShip the public beta on **December 4**. Owner: me; agents keep the notes below current.\n\n## Checklist\n\n- [x] Freeze features\n- [x] Draft the [[Release notes]]\n- [ ] Final pass on pricing\n- [ ] Announce\n\n## In progress\n\n```pad-view\nquery: #status:doing\n```",
    ["launch", "project"],
  );
  const notes = await note(
    "# Release notes\n\n## Beta 0.9\n\n- **Share links**: send a read-only link to anyone, no account needed.\n- **Boards**: group a search into columns by tag.\n- Faster search on large scratchpads.\n\n_Drafted from the merged pull requests._",
    ["launch"],
    { parent_id: plan.id },
    "claude-code",
  );
  await note(
    "# Beta feedback\n\n- 14 testers, 9 replied\n- Most asked for: offline on phones ✅\n- Confusing: the Reference toggle",
    ["launch"],
    { parent_id: plan.id },
    "claude",
  );

  await api("PUT", `/api/pins/${plan.id}`);
  await api("POST", "/api/views", {
    name: "Launch board",
    query: "#launch",
    layout: "board",
    options: { groupBy: { by: "prefix", prefix: "status:", columns: ["todo", "doing", "done"] } },
  });
  const { share } = await api<{ share: { path: string } }>("POST", `/api/notes/${notes.id}/share`);
  return { plan: plan.id, shared: share.path };
}

const scenario: Scenario<Awaited<ReturnType<typeof seed>>> = {
  seed,
  shots: ({ plan, shared }) => {
    const openPlan = {
      path: `/?note=${plan}`,
      act: async (page: import("playwright-core").Page) => {
        await page
          .getByRole("region", { name: /Embedded view/ })
          .getByText("Fix the onboarding bug")
          .waitFor();
      },
    };
    return [
      { name: "app", ...openPlan },
      { name: "app-dark", ...openPlan, dark: true },
      {
        name: "board",
        path: "/?q=%23launch&layout=board",
        height: 680,
        act: async (page) => {
          await page.getByText("Set up the status page").waitFor();
        },
      },
      { name: "phone", ...openPlan, width: 390, height: 844 },
      {
        name: "shared",
        path: shared,
        width: 390,
        height: 560,
        act: async (page) => {
          await page.getByRole("heading", { name: "Release notes" }).waitFor();
        },
      },
    ];
  },
};

for (const file of await shoot(scenario, OUT)) console.log(file);
