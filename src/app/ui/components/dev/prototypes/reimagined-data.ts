import type { CoverTone } from "./stationery-tokens";

export type DeskWidgetId =
  | "pad"
  | "activity"
  | "finances"
  | "notebooks"
  | "desk"
  | "views"
  | "recent";

export type DeskWidgetConfig = {
  id: DeskWidgetId;
  label: string;
  enabled: boolean;
};

export type NotebookDisplayOpts = {
  coverStyle: "spine" | "band";
  showMetric: boolean;
  showChecklist: boolean;
  showAgent: boolean;
  showPaper: boolean;
};

export type DeskStickiesStyle = "masonry" | "grid" | "rows";

export type DeskPresetName = "balanced" | "power-user" | "minimal";

export const DESK_PRESETS: Record<
  DeskPresetName,
  {
    widgets: DeskWidgetConfig[];
    notebooks: NotebookDisplayOpts;
    stickiesStyle: DeskStickiesStyle;
  }
> = {
  balanced: {
    widgets: [
      { id: "activity", label: "Agent & human activity", enabled: true },
      { id: "notebooks", label: "Notebook shelf (Spaces)", enabled: true },
      { id: "desk", label: "Active Desk (replaces Pins)", enabled: true },
      { id: "pad", label: "Quick-Access Waiter’s pad", enabled: true },
      { id: "finances", label: "Finances snapshot", enabled: false },
      { id: "views", label: "Saved views", enabled: true },
      { id: "recent", label: "Recent notes", enabled: true },
    ],
    notebooks: {
      coverStyle: "spine",
      showMetric: true,
      showChecklist: true,
      showAgent: true,
      showPaper: true,
    },
    stickiesStyle: "masonry",
  },
  "power-user": {
    widgets: [
      { id: "pad", label: "Quick-Access Waiter’s pad", enabled: true },
      { id: "finances", label: "Finances snapshot", enabled: true },
      { id: "activity", label: "Agent & human activity", enabled: true },
      { id: "notebooks", label: "Notebook shelf (Spaces)", enabled: true },
      { id: "desk", label: "Active Desk (replaces Pins)", enabled: true },
      { id: "views", label: "Saved views", enabled: true },
      { id: "recent", label: "Recent notes", enabled: false },
    ],
    notebooks: {
      coverStyle: "spine",
      showMetric: true,
      showChecklist: true,
      showAgent: true,
      showPaper: false,
    },
    stickiesStyle: "rows",
  },
  minimal: {
    widgets: [
      { id: "notebooks", label: "Notebook shelf (Spaces)", enabled: true },
      { id: "desk", label: "Active Desk (replaces Pins)", enabled: true },
      { id: "pad", label: "Quick-Access Waiter’s pad", enabled: false },
      { id: "activity", label: "Agent & human activity", enabled: false },
      { id: "finances", label: "Finances snapshot", enabled: false },
      { id: "views", label: "Saved views", enabled: false },
      { id: "recent", label: "Recent notes", enabled: true },
    ],
    notebooks: {
      coverStyle: "band",
      showMetric: false,
      showChecklist: true,
      showAgent: false,
      showPaper: true,
    },
    stickiesStyle: "masonry",
  },
};

export type GalleryCard = {
  id: string;
  title: string;
  body: string;
  space: "Money" | "Autumn Release" | "Reading & Ideas" | "Household";
  tone: CoverTone;
  status: "todo" | "doing" | "review" | "done";
  tags: string[];
  author: "You" | "claude-code" | "codex";
  updated: string;
  visual?: { label: string; caption: string };
  checklist?: { done: number; total: number; lines: string[] };
  props: Partial<Record<"amount" | "due" | "category" | "priority", string>>;
};

export const GALLERY_CARDS: readonly GalleryCard[] = [
  {
    id: "g1",
    title: "May budget guardrails",
    body: "Keep dining under R$ 800 and settle USD cloud invoice before the 25th.",
    space: "Money",
    tone: "sage",
    status: "doing",
    tags: ["budget", "may"],
    author: "You",
    updated: "18m ago",
    props: { amount: "R$ 1.840,50", due: "2027-05-25", category: "budget", priority: "high" },
  },
  {
    id: "g2",
    title: "Warm kitchen cabinet moodboard & brass pull spacing",
    body: "Testing brushed brass 128mm handles against warm linen fronts and matte oak shelves. Need final quote by Friday.",
    space: "Household",
    tone: "amber",
    status: "review",
    tags: ["design", "home", "quote"],
    author: "You",
    updated: "2h ago",
    visual: { label: "Swatch · Warm Linen + Brass", caption: "128 mm handle reference" },
    props: { amount: "R$ 2.150,00", due: "2027-05-16", category: "home", priority: "medium" },
  },
  {
    id: "g3",
    title: "Call electrician",
    body: "20A breaker quote — Thursday morning.",
    space: "Household",
    tone: "terracotta",
    status: "todo",
    tags: ["errand"],
    author: "You",
    updated: "3h ago",
    props: { due: "2027-05-14", priority: "high" },
  },
  {
    id: "g4",
    title: "Autumn Release — Go/No-Go checklist",
    body: "Final verification steps shared between you and your agents before cutting the release.",
    space: "Autumn Release",
    tone: "terracotta",
    status: "doing",
    tags: ["plan", "release"],
    author: "claude-code",
    updated: "12m ago",
    checklist: {
      done: 3,
      total: 5,
      lines: [
        "[x] Rehearse Postgres migration on 2 accounts",
        "[x] 320 px layout sweep on Finances & Activity",
        "[ ] Smoke test Raycast & changelog",
      ],
    },
    props: { due: "2027-05-18", category: "release", priority: "high" },
  },
  {
    id: "g5",
    title: "Quote — A Pattern Language",
    body: "“When a workspace lets you spread cards out by height and still fold into a crisp ledger when numbers matter, you stop fighting the tool.”",
    space: "Reading & Ideas",
    tone: "slate",
    status: "done",
    tags: ["quote", "architecture"],
    author: "You",
    updated: "Yesterday",
    props: { category: "reading", priority: "low" },
  },
  {
    id: "g6",
    title: "Cloud hosting invoice (USD)",
    body: "Monthly server bill auto-logged by codex as pending reconciliation.",
    space: "Money",
    tone: "sage",
    status: "todo",
    tags: ["entry", "software"],
    author: "codex",
    updated: "45m ago",
    props: { amount: "-US$ 24.00", due: "2027-05-20", category: "software", priority: "medium" },
  },
  {
    id: "g7",
    title: "Balcony herb watering cadence & potting mix notes",
    body: "Basil & mint prefer morning sun and damp coco-coir mix; rosemary needs gritty drainage every 4 days.",
    space: "Reading & Ideas",
    tone: "sage",
    status: "done",
    tags: ["garden", "reference"],
    author: "You",
    updated: "4d ago",
    visual: { label: "Reference · Soil 60/30/10", caption: "Coco coir · Perlite · Compost" },
    props: { category: "garden", priority: "low" },
  },
];
