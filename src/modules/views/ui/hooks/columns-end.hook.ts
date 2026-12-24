import { useEffect, useRef } from "react";

import type { Listed } from "@/app/ui/hooks/listed.hook";

/** A column's cards, where they scroll apart from the other columns'. */
const CARDS = "[data-slot=pad-board-cards]";

/** Whether no more than a columnful of it is left to scroll: none is, of an empty one. */
const nearEnd = (el: Element) =>
  el.scrollHeight - el.scrollTop - el.clientHeight <= el.clientHeight;

/**
 * A ref for a board whose columns scroll each on its own. It has no one end for `ListEnd` to
 * watch come into view, so the next notes load as any column is scrolled near its end, or while
 * none has much left to scroll.
 */
export function useColumnsEnd({ canLoadMore, loading, loadMore }: Listed, scrolls: boolean) {
  const board = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = board.current;
    if (!el || !scrolls || !canLoadMore || loading) return undefined;
    if ([...el.querySelectorAll(CARDS)].every(nearEnd)) {
      loadMore();
      return undefined;
    }
    const onScroll = ({ target }: Event) => {
      if (target instanceof Element && target.matches(CARDS) && nearEnd(target)) loadMore();
    };
    // A scroll doesn't bubble: heard on its way down.
    el.addEventListener("scroll", onScroll, true);
    return () => el.removeEventListener("scroll", onScroll, true);
  });
  return board;
}
