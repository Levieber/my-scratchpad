import type { ReactNode } from "react";

import { BusyScope, BusySeam } from "@/shared/ui/components/messages/busy";
import { PageBusy, usePageBusyCounter } from "@/shared/ui/components/messages/loading-bar";
import { UnreadScope } from "@/shared/ui/components/messages/offline-notice";
import { cn } from "@/shared/ui/helpers/utils";
import { useKeptPlace } from "@/shared/ui/hooks/kept-place.hook";

/**
 * A page's body, the one column that scrolls (`Page`). Where it begins, under the header and the
 * toolbar, a part of it that waits shows a bar (`usePageBusy`): in the page's own chrome, over no
 * content, and taking no room.
 */
export function PageBody({
  keepPlace,
  className,
  children,
}: {
  /** What the scroll is kept for (`Page`'s `keepPlace`). */
  keepPlace?: string | (() => string) | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  const body = useKeptPlace(keepPlace);
  const { busy, report } = usePageBusyCounter();
  return (
    <BusyScope busy={busy}>
      <BusySeam />
      <div
        ref={body}
        data-slot="pad-page-body"
        // Its top padding is a variable, so what sticks inside (a table's header) can stick above
        // it, flush with the scroll's edge, rather than leave a band where the rows show through.
        className={cn(
          "flex min-h-0 flex-1 scroll-column flex-col gap-6 pt-(--page-top) pb-6 [--page-top:--spacing(2)] max-wide:gap-5",
          className,
        )}
      >
        <PageBusy value={report}>
          <UnreadScope stale>{children}</UnreadScope>
        </PageBusy>
      </div>
    </BusyScope>
  );
}
