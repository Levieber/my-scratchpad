import { useEffect, useRef } from "react";

import type { Listed } from "@/app/ui/hooks/listed.hook";
import { useUnreadCause } from "@/modules/offline/ui/hooks/unread-cause.hook";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading, type Shape } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useSaid } from "@/shared/ui/hooks/said.hook";
import { useUnread } from "@/shared/ui/hooks/unread.hook";

/**
 * Below any layout: why it is empty, or more to load. The next page loads by itself as the end of
 * the list nears (a screenful early); the button stays for the keyboard, and where it doesn't.
 * `pressed`: only when the button is, below what loads as it scrolls itself (a board's columns).
 */
export function ListEnd({
  listed,
  pressed = false,
  standIn,
  quiet = false,
}: {
  listed: Listed;
  pressed?: boolean;
  /** What stands in for a list with nothing to show yet; without it, the words alone. */
  standIn?: Shape;
  /** Placeholders stand elsewhere (a board's columns), so loading is only said, not shown. */
  quiet?: boolean;
}) {
  const { top, rest, searching, canLoadMore, loadMore, loading } = listed;
  const more = useRef<HTMLButtonElement>(null);
  const cause = useUnreadCause();
  const online = cause !== "offline";
  const empty = rest.length === 0 && top.length === 0;
  const first = standIn !== undefined && loading && empty;
  const loadingWords = online ? t.common.loading : t.common.offlineUnread;
  // A board's and a table's placeholders are their own, so the screen's warning is asked for here.
  const unread = cause !== null && loading && empty && standIn === undefined;
  const warned = useUnread(unread) && unread;
  const said = useSaid(loading && !first && !warned ? loadingWords : "");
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
      {empty && !loading && (
        <ListMessage>{searching ? t.shell.noMatches : t.notes.noNotes}</ListMessage>
      )}
      {first && <Loading shape={standIn} />}
      {/* Always there, so a screen reader hears it fill; it takes room only when it says something. */}
      <output
        className={cn(
          "block text-center text-xs text-muted-foreground not-empty:p-2.5",
          // Pinned notes can show before the rest: without the words they would pass for them all.
          quiet && online && empty && !listed.answered && "sr-only",
          // Notes dimmed under a bar at the top say it already; words below would only add height.
          listed.stale && "sr-only",
        )}
      >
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
