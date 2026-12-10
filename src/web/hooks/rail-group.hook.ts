import { useStore } from "@/web/hooks/store.hook";
import { collapsedGroups, collapseGroup, type RailGroupName } from "@/web/lib/rail-groups";

/** Whether this device shows what is in a group of the rail: `RailGroup`'s `open`, and changing it. */
export const useRailGroup = (name: RailGroupName) => ({
  open: !useStore(collapsedGroups).has(name),
  onOpenChange: (open: boolean) => collapseGroup(name, !open),
});
