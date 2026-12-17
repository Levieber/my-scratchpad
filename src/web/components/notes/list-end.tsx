import { useEffect, useRef } from "react";

import { ChipButton } from "@/web/components/shell/chip";
import { ListMessage } from "@/web/components/shell/list-message";
import type { Listed } from "@/web/hooks/listed.hook";
import { useSaid } from "@/web/hooks/said.hook";
import { t } from "@/web/lib/lang";

/**
 * Below any layout: why it is empty, or more to load. The next page loads by itself as the end of
 * the list nears (a screenful early); the button stays for the keyboard, and where it doesn't.
 * `pressed`: only when the button is, below what loads as it scrolls itself (a board's columns).
 */
export function ListEnd({ listed, pressed = false }: { listed: Listed; pressed?: boolean }) {
  const { top, rest, searching, canLoadMore, loadMore, loading } = listed;
  const more = useRef<HTMLButtonElement>(null);
  const said = useSaid(loading ? t.common.loading : "");
  useEffect(() => {
    const el = more.current;
    if (pressed || !canLoadMore || loading || !el) return undefined;
    // The list scrolls in its page's body (the design layer's pad-page-body), or a board's lanes in
    // the board; the page itself doesn't. Elsewhere (an embedded view) the viewport is the root.
    const root = el.closest("[data-slot=pad-board], [data-slot=pad-page-body]");
    const seen = new IntersectionObserver(
      (entries) => {
        // Chromium can batch an initial off-screen entry and a quick scroll into one callback;
        // inspect the latest entry rather than only the first.
        if (entries.at(-1)?.isIntersecting) loadMore();
      },
      { root, rootMargin: "0px 0px 100% 0px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [pressed, canLoadMore, loading, loadMore]);
  return (
    <>
      {rest.length === 0 && top.length === 0 && !loading && (
        <ListMessage>{searching ? t.shell.noMatches : t.notes.noNotes}</ListMessage>
      )}
      {/* Always there, so a screen reader hears it fill; it takes room only when it says something. */}
      <output className="block text-center text-xs text-muted-foreground not-empty:p-2.5">
        {said}
      </output>
      {canLoadMore && (
        <ChipButton ref={more} className="mx-auto my-2 flex" onClick={loadMore}>
          {t.notes.loadMore}
        </ChipButton>
      )}
    </>
  );
}
