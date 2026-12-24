import { useSyncExternalStore } from "react";

// The `wide` breakpoint (index.css): where a layout that needs room, like the table, has it.
// Asked for on first use, so a render without a window (the design layer's own tests) reads wide.
let query: MediaQueryList | undefined;
const wide = () => (query ??= matchMedia("(min-width: 721px)"));

const subscribe = (fn: () => void) => {
  wide().addEventListener("change", fn);
  return () => wide().removeEventListener("change", fn);
};
const matches = () => wide().matches;
const serverMatches = () => true;

export const useWide = () => useSyncExternalStore(subscribe, matches, serverMatches);
