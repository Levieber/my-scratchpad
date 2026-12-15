import { createContext, type ReactNode, useContext, useMemo } from "react";

import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { useStore } from "@/web/hooks/store.hook";
import { readGroupBy } from "@/web/lib/board";
import { chosenTimeZone } from "@/web/lib/time-zone";
import { type PropertyContext, propertyContextOf } from "@/web/lib/view-properties";

const Context = createContext<PropertyContext | null>(null);

/**
 * What the layout's notes show of their properties, built once for all of them (a table has a
 * cell per note and property): its options, and the day it is in this device's time zone.
 */
export function PropertyContextProvider({ children }: { children: ReactNode }) {
  const { options } = useLayoutSettings();
  const zone = useStore(chosenTimeZone);
  const properties = options.get("properties");
  const highlight = options.get("highlight");
  const groupBy = options.get("groupBy");
  const value = useMemo(
    () => propertyContextOf({ properties, highlight, groupBy: readGroupBy(groupBy), zone }),
    [properties, highlight, groupBy, zone],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePropertyContext() {
  const context = useContext(Context);
  if (!context) throw new Error("A layout is shown through NoteLayout, which gives its properties");
  return context;
}
