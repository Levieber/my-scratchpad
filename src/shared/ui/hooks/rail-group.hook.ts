import {
  collapsedGroups,
  collapseGroup,
  type RailGroupName,
} from "@/shared/ui/helpers/rail-groups";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** Whether this device shows what is in a group of the rail: `RailGroup`'s `open`, and changing it. */
export const useRailGroup = (name: RailGroupName) => ({
  open: !useStore(collapsedGroups).has(name),
  onOpenChange: (open: boolean) => collapseGroup(name, !open),
});
