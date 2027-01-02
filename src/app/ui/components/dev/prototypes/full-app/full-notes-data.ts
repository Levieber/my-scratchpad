import type { CoverTone } from "@/app/ui/components/dev/prototypes/stationery-tokens";

export type FullNote = {
  id: string;
  parentId: string | null;
  title: string;
  body: string;
  space: "Money" | "Autumn Release" | "Reading & Ideas" | "Household";
  tone: CoverTone;
  status: "todo" | "doing" | "review" | "done";
  tags: string[];
  author: "You" | "claude-code" | "codex" | "schedule";
  updated: string;
  ageGroup: "Today" | "Earlier this week" | "Older";
  kind?: "dashboard" | "log" | "note";
  visual?: { label: string; caption: string };
  checklist?: { done: number; total: number; lines: string[] };
  props: Partial<Record<"amount" | "due" | "category" | "priority", string>>;
  backlinks: string[];
  temporary?: boolean | undefined;
  shared?: boolean | undefined;
};

export type StickySlip = { id: string; text: string; tone: CoverTone; linkedNoteId?: string };

export const FULL_NOTES: readonly FullNote[] = [
  {
    id: "n-plan",
    parentId: "n-space-release",
    title: "Autumn Release — Go/No-Go checklist",
    body: "## Release readiness\n\nShared plan between you and connected agents before cutting the release.\n\n- [x] Rehearse Postgres migration on 2 accounts\n- [x] 320 px layout sweep across Finances & Activity\n- [x] Confirm offline outbox survives server restart\n- [ ] Smoke test Raycast extension\n- [ ] Review changelog lines\n\nSee also [[Log: Autumn Release]] and [[May 2027 — Finances Dashboard]].",
    space: "Autumn Release",
    tone: "terracotta",
    status: "doing",
    tags: ["plan", "release"],
    author: "claude-code",
    updated: "12m ago",
    ageGroup: "Today",
    kind: "note",
    checklist: {
      done: 3,
      total: 5,
      lines: ["[x] Postgres rehearsal", "[x] 320 px layout sweep", "[ ] Raycast smoke test"],
    },
    props: { due: "2027-05-18", category: "release", priority: "high" },
    backlinks: ["Log: Autumn Release", "Desk schema notes"],
  },
  {
    id: "n-finances",
    parentId: "n-space-money",
    title: "May 2027 — Finances Dashboard",
    body: "Live financial overview built with `pad-input`, `pad-total`, `pad-form`, and `pad-view` blocks. Switch the editor paper to **Ledger** or **Plain** to compare density.",
    space: "Money",
    tone: "sage",
    status: "doing",
    tags: ["dashboard", "finance", "may"],
    author: "You",
    updated: "18m ago",
    ageGroup: "Today",
    kind: "dashboard",
    props: { amount: "R$ 3.954,10", due: "2027-05-25", category: "budget", priority: "high" },
    backlinks: ["Rent — May 2027", "Cloud hosting invoice (USD)"],
  },
  {
    id: "n-log",
    parentId: "n-space-release",
    title: "Log: Autumn Release",
    body: "14:18 [claude-code] — Checked 320 px & 390 px in light and dark; zero horizontal overflow.\n11:05 [You] — Decided to decouple Desk stickies from Notebooks and make layouts & editor customizable.\n09:40 [codex] — Benchmarked Postgres tag table indexes on 2,000 synthetic notes.",
    space: "Autumn Release",
    tone: "terracotta",
    status: "review",
    tags: ["log", "release"],
    author: "claude-code",
    updated: "12m ago",
    ageGroup: "Today",
    kind: "log",
    props: { category: "log", priority: "medium" },
    backlinks: ["Autumn Release — Go/No-Go checklist"],
  },
  {
    id: "n-mood",
    parentId: "n-space-house",
    title: "Warm kitchen cabinet moodboard & brass pull spacing",
    body: "Testing brushed brass 128mm handles against warm linen fronts and matte oak shelves. Waiting on final carpenter quote before Friday.",
    space: "Household",
    tone: "amber",
    status: "review",
    tags: ["design", "home", "quote"],
    author: "You",
    updated: "2h ago",
    ageGroup: "Today",
    visual: { label: "Swatch · Warm Linen + Brass", caption: "128 mm handle reference" },
    props: { amount: "R$ 2.150,00", due: "2027-05-16", category: "home", priority: "medium" },
    backlinks: ["Call electrician"],
  },
  {
    id: "n-cloud",
    parentId: "n-space-money",
    title: "Cloud hosting invoice (USD)",
    body: "Monthly infrastructure invoice auto-logged by codex as pending reconciliation.",
    space: "Money",
    tone: "sage",
    status: "todo",
    tags: ["entry", "software"],
    author: "codex",
    updated: "45m ago",
    ageGroup: "Today",
    props: { amount: "-US$ 24.00", due: "2027-05-20", category: "software", priority: "medium" },
    backlinks: ["May 2027 — Finances Dashboard"],
  },
  {
    id: "n-rent",
    parentId: "n-space-money",
    title: "Rent — May 2027",
    body: "Recurring monthly rent entry created by schedule from template.",
    space: "Money",
    tone: "sage",
    status: "done",
    tags: ["entry", "home"],
    author: "schedule",
    updated: "Yesterday",
    ageGroup: "Earlier this week",
    props: { amount: "-R$ 2.450,00", due: "2027-05-05", category: "home", priority: "high" },
    backlinks: ["May 2027 — Finances Dashboard"],
  },
  {
    id: "n-electrician",
    parentId: "n-space-house",
    title: "Call electrician",
    body: "Ask for a 20A kitchen breaker quote and Thursday morning window.",
    space: "Household",
    tone: "terracotta",
    status: "todo",
    tags: ["errand"],
    author: "You",
    updated: "Yesterday",
    ageGroup: "Earlier this week",
    props: { due: "2027-05-14", priority: "high" },
    backlinks: [],
  },
  {
    id: "n-quote",
    parentId: "n-space-reading",
    title: "Quote — A Pattern Language",
    body: "“When a workspace lets you spread cards out by height and still fold into a crisp ledger when numbers matter, you stop fighting the tool.”",
    space: "Reading & Ideas",
    tone: "slate",
    status: "done",
    tags: ["quote", "architecture"],
    author: "You",
    updated: "3d ago",
    ageGroup: "Older",
    visual: { label: "Excerpt · Ch. 179 Alcoves", caption: "Warm daylight & quiet corners" },
    props: { category: "reading", priority: "low" },
    backlinks: [],
  },
];

export const INITIAL_SLIPS: StickySlip[] = [
  {
    id: "sl-1",
    text: "Keep May dining under R$ 800; check card rate on the 25th.",
    tone: "sage",
    linkedNoteId: "n-finances",
  },
  {
    id: "sl-2",
    text: "Electrician — 20A kitchen circuit quote, Thu morning.",
    tone: "amber",
    linkedNoteId: "n-electrician",
  },
  {
    id: "sl-3",
    text: "Parcel locker #14 near pharmacy · code 8421 · exp Sat 20:00",
    tone: "slate",
  },
  {
    id: "sl-4",
    text: "Smoke test Raycast + changelog before Autumn Release cut.",
    tone: "terracotta",
    linkedNoteId: "n-plan",
  },
];
