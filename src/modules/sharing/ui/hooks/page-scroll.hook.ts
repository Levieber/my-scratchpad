import { useSyncExternalStore } from "react";

function subscribe(changed: () => void) {
  addEventListener("scroll", changed, { passive: true });
  addEventListener("resize", changed);
  // The note's text arrives after the page, and makes it longer.
  const size = new ResizeObserver(changed);
  size.observe(document.body);
  return () => {
    removeEventListener("scroll", changed);
    removeEventListener("resize", changed);
    size.disconnect();
  };
}

/**
 * Something read of the window's scroll, in a page that scrolls as a whole. `read` answers with a
 * plain value, so whoever asks renders again only when the answer changes, not on every scroll.
 */
export const usePageScroll = <T extends string | number | boolean>(read: () => T) =>
  useSyncExternalStore(subscribe, read);

const beyond = () => document.documentElement.scrollHeight - innerHeight;

/** Whether the page is taller than the window. */
export const overflows = () => beyond() > 1;

/** How much of a long page is above the window's end, in percent; -1 for one with little to scroll. */
export const readSoFar = () =>
  beyond() < innerHeight ? -1 : Math.min(100, Math.round((100 * scrollY) / beyond()));

/** Back to the top of the page, taking the keyboard along: what was pressed may go away there. */
export function toTop() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
  document.querySelector<HTMLElement>("[data-slot=pad-shared]")?.focus({ preventScroll: true });
}
