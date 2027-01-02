import type { ComponentType } from "react";

import { FullAppPrototype } from "./full-app/full-app-prototype";
import { type PrototypeProps, StarterPrototype } from "./starter";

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
      "Complete interactive desktop + mobile Scratchpad prototype — clean rail with Notebooks & Command Bar (⌘K), Open Tabs with temporary scratch notes, Command Palette, Quick jot, Money embedded components, all 7 layouts, Activity, Shared, Trash, and Customize Desk.",
    frame: "fullscreen",
    Component: FullAppPrototype,
  },
];

export const prototypeBySlug = (slug: string) => PROTOTYPES.find((p) => p.slug === slug);
