import { useLayoutEffect, useRef } from "react";

// Where the last page that keeps its place left its body, and for what. One page is on screen at a
// time, so one place is enough: a page coming back with the same `place` returns there.
let left = { place: "", top: 0 };

/**
 * A ref for the column that scrolls: unmounted and mounted again with the same `place`, it comes
 * back where it was; another place, or none, starts at the top.
 */
export function useKeptPlace(place: string | undefined) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = body.current;
    if (place === undefined || !el) return undefined;
    if (left.place === place) el.scrollTop = left.top;
    return () => {
      left = { place, top: el.scrollTop };
    };
  }, [place]);
  return body;
}
