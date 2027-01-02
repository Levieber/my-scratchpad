import type { ActivityItem } from "@/app/ui/components/dev/prototypes/activity-data";
import type { LedgerEntry } from "@/app/ui/components/dev/prototypes/finances-data";

import type { FullNote, OpenTab } from "./state";

export const INITIAL_TABS: readonly OpenTab[] = [
  { id: "n-plan", preview: false },
  { id: "n-finances", preview: false },
];

export const toneOf = (space: FullNote["space"]): FullNote["tone"] =>
  space === "Money" ? "sage" : space === "Household" ? "amber" : "terracotta";

export const nextLedgerStatus = (st: LedgerEntry["status"]): LedgerEntry["status"] =>
  st === "pending" ? "cleared" : st === "cleared" ? "reconciled" : "pending";

export function makeNote(
  id: string,
  space: FullNote["space"],
  title: string,
  body: string,
  temporary = false,
): FullNote {
  return {
    id,
    parentId: null,
    title,
    body,
    space,
    tone: toneOf(space),
    status: "todo",
    tags: [],
    author: "You",
    updated: temporary ? "Unsaved" : "Just now",
    ageGroup: "Today",
    props: {},
    backlinks: [],
    temporary,
  };
}

export function makeActivity(
  id: string,
  space: string,
  summary: string,
  target: string,
  line: string,
): ActivityItem {
  return {
    id,
    actorKind: "human",
    actorLabel: "You",
    client: "pwa",
    when: "Just now",
    space,
    summary,
    reviewed: true,
    changes: [{ target, action: "created", added: [line], removed: [] }],
  };
}

export function openInTabs(tabs: readonly OpenTab[], id: string, keep = false): OpenTab[] {
  const existing = tabs.find((t) => t.id === id);
  if (existing) {
    return keep && existing.preview
      ? tabs.map((t) => (t.id === id ? { ...t, preview: false } : t))
      : [...tabs];
  }
  if (!keep) {
    const idx = tabs.findIndex((t) => t.preview && !t.temporary);
    if (idx >= 0) {
      const copy = [...tabs];
      copy[idx] = { id, preview: true };
      return copy;
    }
    return [...tabs, { id, preview: true }];
  }
  return [...tabs, { id, preview: false }];
}

export function promoteInTabs(tabs: readonly OpenTab[], id: string): OpenTab[] {
  return tabs.map((t) => (t.id === id ? { ...t, preview: false } : t));
}

export function closeInTabs(
  tabs: readonly OpenTab[],
  id: string,
): { nextTabs: OpenTab[]; nextActiveId: string | null } {
  const idx = tabs.findIndex((t) => t.id === id);
  if (idx < 0) return { nextTabs: [...tabs], nextActiveId: null };
  const nextTabs = tabs.filter((t) => t.id !== id);
  return { nextTabs, nextActiveId: nextTabs[idx]?.id ?? nextTabs[idx - 1]?.id ?? null };
}
