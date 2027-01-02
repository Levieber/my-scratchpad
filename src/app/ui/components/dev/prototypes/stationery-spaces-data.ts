import type { CoverTone, PaperStyle } from "./stationery-tokens";

export type SampleWorkspace = {
  id: string;
  name: string;
  kind: "personal" | "shared";
  members: number;
  role: "Owner" | "Editor";
};

export type SampleSpace = {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  cover: CoverTone;
  paper: PaperStyle;
  kindLabel: string;
  noteCount: number;
  updated: string;
  checklist?: { done: number; total: number };
  metric?: { label: string; value: string; tone?: "default" | "success" };
  agentNote?: string;
};

export const WORKSPACES: readonly SampleWorkspace[] = [
  { id: "personal", name: "Personal", kind: "personal", members: 1, role: "Owner" },
  { id: "household", name: "Maple Street Home", kind: "shared", members: 3, role: "Owner" },
  { id: "studio", name: "Northwind Studio", kind: "shared", members: 5, role: "Editor" },
];

export const SPACES: readonly SampleSpace[] = [
  {
    id: "sp-money",
    workspaceId: "personal",
    title: "Money",
    description: "Monthly entries, category budgets, USD→BRL conversions, and bank checks.",
    cover: "sage",
    paper: "ledger",
    kindLabel: "Ledger · records",
    noteCount: 184,
    updated: "18m ago",
    metric: { label: "Left in May", value: "R$ 1.840,50", tone: "success" },
  },
  {
    id: "sp-launch",
    workspaceId: "personal",
    title: "Autumn Release",
    description: "Spec notes, release checklist, and agent progress logs for the Q2 rollout.",
    cover: "terracotta",
    paper: "grid",
    kindLabel: "Project",
    noteCount: 29,
    updated: "12m ago",
    checklist: { done: 9, total: 14 },
    agentNote: "2 agent edits",
  },
  {
    id: "sp-reading",
    workspaceId: "personal",
    title: "Reading & Ideas",
    description: "Book clippings, design references, and essays to revisit.",
    cover: "amber",
    paper: "lined",
    kindLabel: "Notebook",
    noteCount: 64,
    updated: "Yesterday",
  },
  {
    id: "sp-long",
    workspaceId: "personal",
    title: "Quarterly Household Renovation & Supplier Comparison Binder for the Whole Year",
    description: "Quotes, paint swatches, contractor schedules, and warranty receipts.",
    cover: "slate",
    paper: "blank",
    kindLabel: "Binder",
    noteCount: 15,
    updated: "4d ago",
    checklist: { done: 3, total: 11 },
  },
  {
    id: "sp-garden",
    workspaceId: "personal",
    title: "Balcony Garden",
    description: "Watering cadence, soil mix ratios, and seasonal seeds.",
    cover: "sage",
    paper: "lined",
    kindLabel: "Notebook",
    noteCount: 8,
    updated: "9d ago",
  },
  {
    id: "sp-travel",
    workspaceId: "personal",
    title: "Coastal Road Trip",
    description: "Stops, ferry schedules, and packing checklists.",
    cover: "amber",
    paper: "blank",
    kindLabel: "Notebook",
    noteCount: 12,
    updated: "2w ago",
  },
  {
    id: "sp-home-bills",
    workspaceId: "household",
    title: "Shared Bills & Chores",
    description: "Split utilities, grocery rotation, and maintenance log for Maple Street.",
    cover: "sage",
    paper: "ledger",
    kindLabel: "Ledger · records",
    noteCount: 92,
    updated: "1h ago",
    metric: { label: "May split", value: "R$ 920,00 each" },
  },
  {
    id: "sp-home-recipes",
    workspaceId: "household",
    title: "Weeknight Recipes",
    description: "Fast dinners, pantry inventory, and sourdough starter notes.",
    cover: "terracotta",
    paper: "lined",
    kindLabel: "Notebook",
    noteCount: 37,
    updated: "3d ago",
  },
  {
    id: "sp-studio-ops",
    workspaceId: "studio",
    title: "Client Deliverables",
    description: "Design reviews, handoff specs, and weekly sprint logs.",
    cover: "slate",
    paper: "grid",
    kindLabel: "Project",
    noteCount: 54,
    updated: "25m ago",
    checklist: { done: 12, total: 16 },
    agentNote: "1 agent edit",
  },
];
