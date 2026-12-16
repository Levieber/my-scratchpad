import type { ComponentType } from "react";

import { RecurringPrototype } from "./recurring";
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
      "Reference screen built with real shell/ components, Warm Notebook tokens, and sample data.",
    Component: StarterPrototype,
  },
  {
    slug: "recurring",
    title: "Recurring notes",
    description: "A template note's Recurring section: next date, Create now and Skip next.",
    Component: RecurringPrototype,
  },
];

export const prototypeBySlug = (slug: string) => PROTOTYPES.find((p) => p.slug === slug);
