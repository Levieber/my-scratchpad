import { useMemo } from "react";

import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { useStore } from "@/web/hooks/store.hook";
import { readGroupBy } from "@/web/lib/board";
import { chosenTimeZone } from "@/web/lib/time-zone";
import {
  type PropertyContext,
  readDeadline,
  readProperties,
  todayIn,
  withDeadline,
} from "@/web/lib/view-properties";

/** The properties the layout shows and its deadline, with the day it is in this device's zone. */
export function usePropertyContext(): PropertyContext {
  const { options } = useLayoutSettings();
  const zone = useStore(chosenTimeZone);
  const stored = options.get("properties");
  const deadline = readDeadline(options.get("deadline"));
  const groupBy = options.get("groupBy");
  return useMemo(
    () => ({
      properties: withDeadline(readProperties(stored), deadline),
      deadline,
      groupBy: readGroupBy(groupBy),
      today: todayIn(zone),
    }),
    [stored, deadline, groupBy, zone],
  );
}
