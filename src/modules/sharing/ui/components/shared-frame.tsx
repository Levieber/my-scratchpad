import type { ReactNode } from "react";

import { GUTTER, WIDTH } from "@/shared/ui/components/frame/page";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * The sheet's column between two equal margins, for the bar, the sheet and the footer alike: what
 * sits in a margin never moves the sheet off the centre.
 */
const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,var(--column))_minmax(0,1fr)] pr-[max(var(--gutter),env(safe-area-inset-right))] pl-[max(var(--gutter),env(safe-area-inset-left))] *:col-start-2 print:block print:p-0";

export const SHEET =
  "min-w-0 rounded-lg border border-border bg-card p-6 max-wide:p-4 print:border-0 print:bg-transparent print:p-0";

/** What the page is, at the start of its bar. */
export const SharedBrand = () => (
  <span className="flex flex-none items-center gap-1.5">
    <img src="/icon.svg" alt="" width={20} height={20} className="size-5" />
    {t.visitor.sharedNote}
  </span>
);

/**
 * A shared note's page around its sheet. It has no workspace rail beside it, so the window itself
 * scrolls, unlike the app's screens: from anywhere on it, with the phone's own bars folding away,
 * and onto as many sheets of paper as it takes.
 */
export function SharedFrame({
  room = false,
  bar = <SharedBrand />,
  footer,
  aside,
  children,
}: {
  /** For a note that shows more than prose: a wider sheet. */
  room?: boolean;
  bar?: ReactNode;
  footer?: ReactNode;
  /** In the margin after the sheet (`col-start-3!`). */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main
      data-slot="pad-shared"
      // Where the keyboard goes on from after "Back to top".
      tabIndex={-1}
      className={cn(
        "flex min-h-dvh flex-col outline-none print:block print:min-h-0",
        GUTTER,
        room ? WIDTH.reading : WIDTH.prose,
      )}
    >
      <header
        data-slot="pad-shared-bar"
        className={cn(
          COLUMNS,
          "sticky top-0 z-20 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] text-caption text-muted-foreground backdrop-blur-sm print:hidden",
        )}
      >
        <div className="flex h-12 min-w-0 items-center gap-2">{bar}</div>
      </header>
      <div className={cn(COLUMNS, "flex-1 content-start py-7 max-wide:py-4")}>
        {children}
        {aside}
      </div>
      <footer
        className={cn(
          COLUMNS,
          "border-t border-border pb-[env(safe-area-inset-bottom)] text-xs text-muted-foreground print:mt-6",
        )}
      >
        <div className="flex min-h-11 items-center justify-between gap-2">
          <span>{t.visitor.from}</span>
          {footer}
        </div>
      </footer>
    </main>
  );
}

/** The page before its note is here, and before its own code is: the sheet, waiting for its text. */
export const SharedLoading = ({ code = false }: { code?: boolean }) => (
  <div data-slot="pad-shared-sheet" className={SHEET}>
    <Loading shape="lines" code={code} />
  </div>
);
