import type { CoverTone } from "./stationery-tokens";

export type SamplePin = {
  id: string;
  workspaceId: string;
  title: string;
  excerpt: string;
  space?: string;
  tint: CoverTone;
  author: "You" | "claude-code" | "codex";
  updated: string;
  isLongNote?: boolean;
};

export type SampleView = {
  id: string;
  workspaceId: string;
  name: string;
  layout: "table" | "board" | "grid" | "list";
  count: number;
};

export type SampleRecentNote = {
  id: string;
  workspaceId: string;
  title: string;
  space?: string;
  author: "You" | "claude-code" | "codex" | "schedule";
  updated: string;
  progress?: { done: number; total: number };
};

export const PINS: readonly SamplePin[] = [
  {
    id: "pin-1",
    workspaceId: "personal",
    title: "May budget guardrails",
    excerpt:
      "Keep dining under R$ 800; double-check international card settlement before the 25th.",
    space: "Money",
    tint: "sage",
    author: "You",
    updated: "18m ago",
    isLongNote: true,
  },
  {
    id: "pin-2",
    workspaceId: "personal",
    title: "Call electrician about kitchen breaker",
    excerpt: "Ask for a 20A circuit quote and morning window on Thursday.",
    tint: "amber",
    author: "You",
    updated: "1h ago",
  },
  {
    id: "pin-3",
    workspaceId: "personal",
    title: "Autumn Release — Go/No-Go checklist",
    excerpt: "Backup rehearsal passed; waiting on mobile smoke test and changelog review.",
    space: "Autumn Release",
    tint: "terracotta",
    author: "claude-code",
    updated: "12m ago",
    isLongNote: true,
  },
  {
    id: "pin-4",
    workspaceId: "personal",
    title: "Wi-Fi & router reset codes",
    excerpt: "Guest SSID on VLAN 20; fiber modem resets with a 10s hold.",
    tint: "slate",
    author: "You",
    updated: "3d ago",
  },
  {
    id: "pin-5",
    workspaceId: "personal",
    title: "Dentist follow-up questions",
    excerpt: "Bring panoramic scan from January; ask about night guard adjustment.",
    tint: "amber",
    author: "You",
    updated: "5d ago",
  },
  {
    id: "pin-6",
    workspaceId: "personal",
    title: "Book quote — The Timeless Way",
    excerpt: "Every room needs natural light from two sides so people don’t squint.",
    space: "Reading & Ideas",
    tint: "terracotta",
    author: "You",
    updated: "6d ago",
  },
  {
    id: "pin-7",
    workspaceId: "personal",
    title: "Agent rules for finance entries",
    excerpt: "Always tag expenses with negative BRL amounts and status:pending.",
    space: "Money",
    tint: "sage",
    author: "codex",
    updated: "1w ago",
    isLongNote: true,
  },
  {
    id: "pin-8",
    workspaceId: "personal",
    title: "Parcel locker pickup code & extended tracking reference for replacement desk lamp",
    excerpt: "Locker #14 near the pharmacy, expires Saturday 20:00.",
    tint: "slate",
    author: "You",
    updated: "1w ago",
  },
  {
    id: "pin-h1",
    workspaceId: "household",
    title: "Saturday market list",
    excerpt: "Coffee beans, sourdough, cherry tomatoes, olive oil, dish soap.",
    space: "Shared Bills & Chores",
    tint: "amber",
    author: "You",
    updated: "2h ago",
  },
  {
    id: "pin-s1",
    workspaceId: "studio",
    title: "Friday client demo agenda",
    excerpt: "Walk through mobile checkout flow, keyboard traps fixed, and Q3 scope.",
    space: "Client Deliverables",
    tint: "terracotta",
    author: "You",
    updated: "40m ago",
  },
];

export const VIEWS: readonly SampleView[] = [
  { id: "v1", workspaceId: "personal", name: "May ledger", layout: "table", count: 42 },
  { id: "v2", workspaceId: "personal", name: "Release board", layout: "board", count: 14 },
  { id: "v3", workspaceId: "personal", name: "Agent logs", layout: "list", count: 19 },
  { id: "v4", workspaceId: "personal", name: "Reading deck", layout: "grid", count: 27 },
  { id: "v5", workspaceId: "household", name: "May split table", layout: "table", count: 18 },
  { id: "v6", workspaceId: "studio", name: "Sprint board", layout: "board", count: 21 },
];

export const RECENT_NOTES: readonly SampleRecentNote[] = [
  {
    id: "r1",
    workspaceId: "personal",
    title: "Log: Autumn Release — mobile layout sweep",
    space: "Autumn Release",
    author: "claude-code",
    updated: "12m ago",
    progress: { done: 5, total: 6 },
  },
  {
    id: "r2",
    workspaceId: "personal",
    title: "May 2027 — Finances Dashboard",
    space: "Money",
    author: "You",
    updated: "18m ago",
  },
  {
    id: "r3",
    workspaceId: "personal",
    title: "Drafting API pagination edge cases with very long subtitle and multiple filters",
    space: "Autumn Release",
    author: "codex",
    updated: "45m ago",
    progress: { done: 2, total: 5 },
  },
  {
    id: "r4",
    workspaceId: "personal",
    title: "Rent — May 2027",
    space: "Money",
    author: "schedule",
    updated: "Today 06:00",
  },
  {
    id: "r5",
    workspaceId: "household",
    title: "May electricity bill split",
    space: "Shared Bills & Chores",
    author: "You",
    updated: "1h ago",
  },
  {
    id: "r6",
    workspaceId: "studio",
    title: "Client feedback synthesis — Wave 2",
    space: "Client Deliverables",
    author: "claude-code",
    updated: "25m ago",
    progress: { done: 4, total: 4 },
  },
];
