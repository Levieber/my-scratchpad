// A workspace in use for a year, the same on every run: what a busy screen is tested and looked at
// with (busy.test.ts, scripts/busy-screenshots.ts), since a rail, a header or a toolbar that holds
// six notes can still break under a hundred. Written through the API alone, as any client would.
// Imports nothing of bun:test, so a script can run it.
import type { Api } from "@test/support";

import type { Note, NoteInput } from "@/shared/domain";
import { MAX_PINS } from "@/shared/pins";

/** A chain of pages, each under the one before: its titles are what breadcrumbs have to hold. */
const CHAIN = [
  "Engineering",
  "Platform Infrastructure",
  "Distributed Storage Engine",
  "Zero-Downtime Migrations",
  "2026 Q4 Multi-Region Rollout Plan",
  "Canary Verification Checklist",
  "Automated Rollback Procedures and Runbook",
] as const;

/** Each Space: what it says it is for, then the notes and the tasks in it. */
const SPACES: Record<string, { about: string; notes: string[]; tasks: string[] }> = {
  Engineering: {
    about: "Architecture, incidents and how the team ships",
    // The hub: pages and plain notes side by side, more than any tree or footer shows at once.
    notes: [
      "Architecture decisions",
      "API style guide",
      "Incident reviews",
      "On-call handbook",
      "Release process",
      "Search and indexing",
      "Security reviews",
      "Testing strategy",
      "Web client performance",
      "Accessibility audit, October",
      "Background jobs inventory",
      "Build times, week by week",
      "Caching, and what invalidates it",
      "Code review expectations",
      "Data retention questions",
      "Dependency upgrade notes",
      "Error budget for the quarter",
      "Feature flags still in the code",
      "Glossary for new engineers",
      "How we name things",
      "Local development setup",
      "Logging, metrics and traces",
      "Meeting notes: platform sync",
      "Offline sync: open questions",
      "Postgres or SQLite, one more time",
      "Rate limits by endpoint",
      "Reading list: distributed systems",
      "Service ownership",
      "Slow queries worth fixing",
      "Third-party outages",
      "Why the outbox is append-only",
    ],
    tasks: [
      "Upgrade the runtime everywhere",
      "Retire the old export job",
      "Document the on-call rotation and its escalation path",
    ],
  },
  "Product Design": {
    about: "Screens in progress, the design system, critique notes",
    notes: ["Onboarding, third draft", "Empty states we like"],
    tasks: ["Redraw the icon set", "Audit contrast in dark mode", "Prototype the tabs"],
  },
  "Customer Research": {
    about: "Interviews, surveys and what people actually asked for",
    notes: ["Interview guide", "What churned customers said in the November survey"],
    tasks: ["Recruit five interviewees", "Summarize the survey", "Tag old interviews"],
  },
  "Marketing & Launches": {
    about: "Announcements, the calendar and the press kit",
    notes: ["Launch calendar", "Press kit"],
    tasks: ["Draft the announcement post", "Record a two-minute demo", "Update the pricing page"],
  },
  "Finance & Billing": {
    about: "Budget, invoices and tax",
    notes: ["Cloud hosting costs", "Tax checklist for the year"],
    tasks: ["Reconcile November", "Renew the domain", "Send the December invoices"],
  },
  "People & Hiring": {
    about: "Open roles, interviews and onboarding",
    notes: ["Interview loop for the infrastructure role", "First week checklist"],
    tasks: ["Post the design role", "Plan the offsite", "Collect feedback on the loop"],
  },
  "Home & Family": {
    about: "Groceries, repairs, birthdays",
    notes: ["Birthday presents", "Who to call when something breaks"],
    tasks: ["Fix the kitchen tap", "Order winter tyres", "Book the school visit"],
  },
  "Side Projects": {
    about: "Small things built on weekends",
    notes: ["Ideas worth an afternoon", "Garden sensor wiring"],
    tasks: ["Solder the new board", "Write the README", "Publish the map of benches"],
  },
  "Health & Training": {
    about: "Runs, appointments and recipes that worked",
    notes: ["Half-marathon plan", "Recipes that worked"],
    tasks: ["Book the dentist", "Buy running shoes", "Finish week six"],
  },
  "Travel Planning": {
    about: "Trips booked and trips imagined",
    notes: ["Lisbon in spring", "Packing list that covers every season"],
    tasks: ["Compare night trains", "Renew the passport", "Ask about the cat"],
  },
};

const HUB = CHAIN[0];

/** How many of the hub's notes are pages, each with a note under it. */
const HUB_PAGES = 9;

const STATUSES = ["backlog", "todo", "doing", "review", "blocked", "done"];

/** A long tail, shared out over the notes: what they are about, as a year of tagging leaves it. */
const TOPICS =
  "accessibility alerts analytics api architecture archive automation backup billing books bugs calendar charts checklist cleanup colors contracts copy costs css data database decisions deploy docs email errors events experiments family feedback finance focus forms garden health hiring icons ideas incident infra interviews kitchen launch learning legal logs maps meeting metrics migration mobile money music naming network offline onboarding performance photos planning privacy process quality queries questions reading recipes release research review runbook running search security setup shopping sqlite support survey sync taxes testing travel typography video weekend workflow writing".split(
    " ",
  );

const AUTHORS = ["human", "claude-code", "human", "codex-cli"] as const;

const BOARD = "Delivery board";
const SWIMLANES = "Delivery by Space";

const VIEWS = [
  { name: BOARD, query: "#task", layout: "board", options: {} },
  // Another search than the board's, since a view is also found by its search.
  { name: SWIMLANES, query: "#sprint", layout: "board", options: { rowsBy: "space" } },
  { name: "Blocked right now", query: "#status:blocked" },
  { name: "Sprint, by status", query: "#sprint #task", layout: "sections" },
  { name: "Written by agents this month", query: "author:agent", layout: "table" },
  { name: "Reading list", query: "#reading" },
  { name: "Incidents", query: "#incident", layout: "table" },
  { name: "Decisions", query: "#decisions", layout: "grid" },
  { name: "Meeting notes", query: "#meeting" },
  { name: "Recipes", query: "#recipes", layout: "grid" },
  { name: "Open questions", query: "#questions" },
  { name: "Everything under way", query: "#status:doing" },
] as const;

/** What a test or a shot needs to find its way in the workspace. */
export type Busy = {
  /** The Space with dozens of notes under it and linking to it. */
  hub: Note;
  /** The note at the end of the chain, revised again and again. */
  deep: Note;
  /** The titles of the pages above `deep`, from the top down: the hub's first. */
  above: readonly string[];
  /** The saved board of six columns, and the one with a row per Space, by name. */
  board: string;
  swimlanes: string;
};

/** Writes the workspace on the server `api` speaks to. */
export async function seedBusy(api: Api): Promise<Busy> {
  let written = 0;
  /** A note by the next author in turn, with the next three topics. */
  const note = (input: NoteInput & { title: string }) => {
    const i = written++;
    const topics = [0, 1, 2].map((k) => TOPICS[(i * 3 + k) % TOPICS.length]!);
    return api<Note>(
      "POST",
      "/api/notes",
      { ...input, tags: [...(input.tags ?? []), ...topics] },
      AUTHORS[i % AUTHORS.length],
    );
  };
  const text = (title: string) =>
    `# ${title}\n\nWhat we know so far, and what is left to find out.\n\n- [x] Write it down\n- [ ] Ask whoever did it last time`;

  const spaces: Note[] = [];
  let tasks = 0;
  for (const [title, { about, notes, tasks: todo }] of Object.entries(SPACES)) {
    const body = `# ${title}\n\n${about}`;
    const space = await note({ title, body, tags: ["space"] });
    spaces.push(space);
    for (const [i, name] of notes.entries()) {
      // Under the hub, each also links back to it.
      const links = title === HUB ? `\n\nPart of [[${HUB}]].` : "";
      const under = await note({ title: name, body: text(name) + links, parent_id: space.id });
      if (title === HUB && i < HUB_PAGES)
        await note({ title: `${name}: details`, body: text(name), parent_id: under.id });
    }
    for (const name of todo) {
      const status = `status:${STATUSES[tasks++ % STATUSES.length]}`;
      const tags = ["task", "sprint", status];
      await note({ title: name, body: text(name), parent_id: space.id, tags });
    }
  }
  const hub = spaces[0]!;

  let deep = hub;
  const chain: Note[] = [];
  for (const title of CHAIN.slice(1)) {
    deep = await note({ title, body: text(title), parent_id: deep.id });
    chain.push(deep);
  }
  // By two authors in turn: saves by one author close together are one revision.
  for (let step = 1; step <= 24; step++)
    await api(
      "PATCH",
      `/api/notes/${deep.id}`,
      { body: `${deep.body}\n${"- [ ] Check one more region\n".repeat(step)}` },
      step % 2 ? "claude-code" : "human",
    );

  for (const { name, query, ...shown } of VIEWS) {
    const options =
      "options" in shown
        ? {
            ...shown.options,
            groupBy: { by: "prefix", prefix: "status:", columns: STATUSES, hideNone: true },
          }
        : {};
    await api("POST", "/api/views", { name, query, ...shown, options });
  }

  // Every pin the API allows: the chain's long titles, then Spaces.
  for (const { id } of [...chain.slice(-3), ...spaces].slice(0, MAX_PINS))
    await api("PUT", `/api/pins/${id}`);

  return {
    hub: await api<Note>("GET", `/api/notes/${hub.id}`),
    deep: await api<Note>("GET", `/api/notes/${deep.id}`),
    above: CHAIN.slice(0, -1),
    board: BOARD,
    swimlanes: SWIMLANES,
  };
}
