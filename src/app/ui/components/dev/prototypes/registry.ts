import type { ComponentType } from "react";

import { ActivityLogbookPrototype } from "./activity-logbook";
import { FinancesDashboardPrototype } from "./finances-dashboard";
import { FullAppPrototype } from "./full-app/full-app-prototype";
import { HomeNotebooksAPrototype, HomeNotebooksBPrototype } from "./home-notebooks";
import { IndexCardsPrototype } from "./index-cards";
import { ReimaginedDeskPrototype } from "./reimagined-desk";
import { ReimaginedGalleryPrototype } from "./reimagined-gallery";
import { ReimaginedPadPrototype } from "./reimagined-pad";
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
    slug: "full-app",
    title: "Full App Shell",
    description:
      "Complete interactive shell with real Workspace rail, distinct Notebook volumes vs. Sticky slips, all 7 note layouts (List, Index Grid, Masonry, Table, Board, Sections, Pages), customizable Note Editor, Finances, Activity, Waiter’s pad, and Customize App.",
    frame: "fullscreen",
    states: ["balanced", "auto-focus", "layouts", "editor"],
    Component: FullAppPrototype,
  },
  {
    slug: "reimagined-desk",
    title: "Desk (Home)",
    description:
      "Reimagined customizable Home dashboard: toggle/reorder widgets, Notebook card properties, Active Desk (replaces legacy Pins), and Waiter’s pad.",
    states: ["balanced", "power-user", "minimal", "empty"],
    Component: ReimaginedDeskPrototype,
  },
  {
    slug: "reimagined-gallery",
    title: "Masonry & Views",
    description:
      "Pinterest-style variable-height Masonry vs. Equal Index Grid vs. clean Board, with user-chosen card fields & properties.",
    states: ["masonry", "index-grid", "board", "empty"],
    Component: ReimaginedGalleryPrototype,
  },
  {
    slug: "reimagined-pad",
    title: "Custom Pad",
    description:
      "User-customizable Quick-Access Waiter’s pad with editable presets (Pile, #log append, Money expense, Agent handoff) + torn pile triage.",
    states: ["full", "customize", "empty"],
    Component: ReimaginedPadPrototype,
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
  {
    slug: "home-notebooks-a",
    title: "Home A (Tool-first)",
    description: "Earlier direction A: restrained Warm Notebook spines on Spaces + compact pins.",
    states: ["full", "busy", "empty"],
    Component: HomeNotebooksAPrototype,
  },
  {
    slug: "home-notebooks-b",
    title: "Home B (Stationery)",
    description: "Earlier direction B: expressive notebook covers + top sticky blotter.",
    states: ["full", "busy", "empty"],
    Component: HomeNotebooksBPrototype,
  },
  {
    slug: "sticky-notes",
    title: "Sticky notes",
    description: "Earlier look-vs-kind sticky notes comparison and 8-pin full-limit swap.",
    states: ["look", "kind", "full-limit", "empty"],
    Component: StickyNotesPrototype,
  },
  {
    slug: "waiters-pad",
    title: "Waiter’s pad",
    description: "Earlier fixed-destination Waiter’s pad sketch.",
    states: ["full", "empty"],
    Component: WaitersPadPrototype,
  },
  {
    slug: "index-cards",
    title: "Index cards",
    description: "Earlier index cards board & spread sketch.",
    states: ["board", "spread", "empty"],
    Component: IndexCardsPrototype,
  },
];

export const prototypeBySlug = (slug: string) => PROTOTYPES.find((p) => p.slug === slug);
