import type { ComponentType } from "react";

import { ActivityLogbookPrototype } from "./activity-logbook";
import { FinancesDashboardPrototype } from "./finances-dashboard";
import { HomeNotebooksAPrototype, HomeNotebooksBPrototype } from "./home-notebooks";
import { IndexCardsPrototype } from "./index-cards";
import { type PrototypeProps, StarterPrototype } from "./starter";
import { StickyNotesPrototype } from "./sticky-notes";
import { WaitersPadPrototype } from "./waiters-pad";

export type PrototypeEntry = {
  /** URL slug under `/_dev/prototypes/<slug>`. */
  slug: string;
  title: string;
  description: string;
  /**
   * `"page"` (default): renders inside the workbench frame (with rail + theme toggle; pass
   * `?bare=1` to hide the rail for standalone screenshots).
   * `"fullscreen"`: owns the entire viewport (for prototypes with their own `Workspace`).
   */
  frame?: "page" | "fullscreen";
  /**
   * The states it can be opened in, the first by default: `?state=<name>` here, and a button for
   * each on the page that `bun run prototype:page` makes.
   */
  states?: readonly string[];
  Component: ComponentType<PrototypeProps>;
};

/**
 * Dev-only registry of temporary prototype screens. Add an entry here while designing or
 * screenshotting an issue, and remove it once the feature ships.
 */
export const PROTOTYPES: readonly PrototypeEntry[] = [
  {
    slug: "starter",
    title: "Starter prototype",
    description:
      "Reference screen built with real shared/ui/components/ components, Warm Notebook tokens, and sample data.",
    states: ["full", "empty"],
    Component: StarterPrototype,
  },
  {
    slug: "home-notebooks-a",
    title: "Home A (Tool-first)",
    description:
      "Direction A: restrained Warm Notebook spines on Spaces, Workspace switcher separate from Spaces, compact pins (separate from Spaces), quiet agent strip.",
    states: ["full", "busy", "empty"],
    Component: HomeNotebooksAPrototype,
  },
  {
    slug: "home-notebooks-b",
    title: "Home B (Stationery)",
    description:
      "Direction B: expressive notebook covers with paper styles, top sticky blotter, interactive cover/paper picker, Workspace vs Space contrast.",
    states: ["full", "busy", "empty"],
    Component: HomeNotebooksBPrototype,
  },
  {
    slug: "sticky-notes",
    title: "Sticky notes",
    description:
      "Side-by-side comparison of sticky notes as a visual look on any pinned note vs. a distinct kind (kind:sticky), plus 8-pin full-limit swap.",
    states: ["look", "kind", "full-limit", "empty"],
    Component: StickyNotesPrototype,
  },
  {
    slug: "waiters-pad",
    title: "Waiter’s pad",
    description:
      "Tear-off quick jot sheet with immediate next sheet, torn-pile triage, and direct append to human #log notes or Money ledger.",
    states: ["full", "empty"],
    Component: WaitersPadPrototype,
  },
  {
    slug: "index-cards",
    title: "Index cards",
    description:
      "Cards spread and Board columns styled as ruled index cards with keyboard/touch reorder, column moves, and WIP limit badge.",
    states: ["board", "spread", "empty"],
    Component: IndexCardsPrototype,
  },
  {
    slug: "finances-dashboard",
    title: "Finances",
    description:
      "Stress test: Money Ledger Space with live pad-input rates/reconciliation, pad-total KPIs, budgets, pad-form entry, and dense pad-view table.",
    states: ["full", "reconcile", "empty"],
    Component: FinancesDashboardPrototype,
  },
  {
    slug: "activity-logbook",
    title: "Activity",
    description:
      "Stress test: unified Human + Agent + Schedule activity stream (diff review, undo with conflict card) and quick-append #log notes.",
    states: ["mixed", "agents-only", "empty"],
    Component: ActivityLogbookPrototype,
  },
];

export const prototypeBySlug = (slug: string) => PROTOTYPES.find((p) => p.slug === slug);
