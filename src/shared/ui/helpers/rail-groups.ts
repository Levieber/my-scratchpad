// The rail's groups this device keeps collapsed. Per device, like its layouts (layout-prefs.ts):
// storage failing (private mode) means every group open.
import { Store } from "@/shared/ui/helpers/store";

const KEY = "pad-rail-collapsed";

const RAIL_GROUPS = ["views", "pages"] as const;
export type RailGroupName = (typeof RAIL_GROUPS)[number];

/** The groups `text` (what was stored) names; one this app no longer has is forgotten. */
export function readCollapsed(text: string | null): ReadonlySet<RailGroupName> {
  try {
    const value: unknown = JSON.parse(text ?? "[]");
    return new Set(Array.isArray(value) ? RAIL_GROUPS.filter((name) => value.includes(name)) : []);
  } catch {
    return new Set();
  }
}

const stored = () => {
  try {
    return readCollapsed(localStorage.getItem(KEY));
  } catch {
    return readCollapsed(null);
  }
};

export const collapsedGroups = new Store(stored());
collapsedGroups.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify([...collapsedGroups.get()]));
  } catch {}
});

export function collapseGroup(name: RailGroupName, collapsed: boolean) {
  const next = new Set(collapsedGroups.get());
  if (collapsed) next.add(name);
  else next.delete(name);
  collapsedGroups.set(next);
}
