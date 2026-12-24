import type { ComponentType } from "react";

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
      "Reference screen built with real shared/ui/components/ components, Warm Notebook tokens, and sample data.",
    Component: StarterPrototype,
  },
];

export const prototypeBySlug = (slug: string) => PROTOTYPES.find((p) => p.slug === slug);
