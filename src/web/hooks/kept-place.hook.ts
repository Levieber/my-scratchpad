import { useLayoutEffect, useRef } from "react";

type Scroll = { top: number; left: number };

// Where the last page that keeps its place left its body, and for what. One page is on screen at a
// time, so one place is enough: a page coming back with the same `place` returns there.
let left = { place: "", scrolls: new Map<string, Scroll>() };

/** What scrolls on the page, by name: its body, and whatever in it says so (`data-keep-scroll`). */
const scrollers = (body: HTMLElement): [string, HTMLElement][] => [
  ["", body],
  ...[...body.querySelectorAll<HTMLElement>("[data-keep-scroll]")].map(
    (el) => [`in ${el.dataset["keepScroll"]}`, el] as [string, HTMLElement],
  ),
];

/**
 * A ref for the column that scrolls: unmounted and mounted again with the same `place`, it comes
 * back where it was, and what scrolls apart in it (a board's columns) too; another place, or none,
 * starts at the top.
 */
export function useKeptPlace(place: string | undefined) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = body.current;
    if (place === undefined || !el) return undefined;
    if (left.place === place)
      for (const [name, scroller] of scrollers(el)) {
        const was = left.scrolls.get(name);
        if (was) scroller.scrollTo(was);
      }
    return () => {
      const scrolls = scrollers(el).map(
        ([name, { scrollTop, scrollLeft }]) =>
          [name, { top: scrollTop, left: scrollLeft }] as const,
      );
      left = { place, scrolls: new Map(scrolls) };
    };
  }, [place]);
  return body;
}
