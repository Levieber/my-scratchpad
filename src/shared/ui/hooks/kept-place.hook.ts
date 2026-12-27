import { useLayoutEffect, useRef } from "react";

type Scroll = { top: number; left: number };

// Where the last page that keeps its place left its body, and for what. One page is on screen at a
// time, so one place is enough: a page coming back with the same `place` returns there.
let left = { place: "", scrolls: new Map<string, Scroll>() };

/** What scrolls on the page: its body, and whatever in it says so, by name (`data-keep-scroll`). */
const scrollers = (body: HTMLElement) => [
  body,
  ...body.querySelectorAll<HTMLElement>("[data-keep-scroll]"),
];
const nameOf = (el: HTMLElement) => el.dataset["keepScroll"] ?? "";

/**
 * A ref for the column that scrolls: unmounted and mounted again with the same `place`, it comes
 * back where it was, and what scrolls apart in it (a board's columns) too; another place, or none,
 * starts at the top. A function reads the place on mount and unmount without subscribing the page
 * to changes in between.
 */
export function useKeptPlace(place: string | (() => string) | undefined) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = body.current;
    const name = typeof place === "function" ? place() : place;
    if (name === undefined || !el) return undefined;
    if (left.place === name)
      for (const scroller of scrollers(el)) {
        const was = left.scrolls.get(nameOf(scroller));
        if (was) scroller.scrollTo(was);
      }
    return () => {
      const at = typeof place === "function" ? place() : place;
      if (at === undefined) return;
      const scrolls = new Map(
        scrollers(el).map((s) => [nameOf(s), { top: s.scrollTop, left: s.scrollLeft }]),
      );
      left = { place: at, scrolls };
    };
  }, [place]);
  return body;
}
