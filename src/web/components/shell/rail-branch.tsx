import type { ReactNode } from "react";

import { ListMessage } from "@/web/components/shell/list-message";
import { QuietLink } from "@/web/components/shell/quiet";
import { useRailLink } from "@/web/components/shell/rail-item";
import { cn } from "@/web/lib/utils";

// The rail's tree (the pages), around its entries (rail-item.tsx): its branches, and what ends one.

/** The levels that indent. Deeper ones stay at the last one's, so the rail keeps room for names. */
const DEEPEST = 5;

/**
 * What is under an entry of the rail's tree, `depth` levels down: half a rem further in, behind a
 * line that shows how far down it goes.
 */
export function RailBranch({ depth, children }: { depth: number; children: ReactNode }) {
  return (
    <div
      data-slot="pad-rail-branch"
      className={cn(
        "flex min-w-0 flex-col gap-0.5",
        // The line and its margin are the half rem.
        depth <= DEEPEST && "ml-1.75 border-l border-border",
      )}
    >
      {children}
    </div>
  );
}

/** A word in the rail under its rows ("only the latest are shown"). */
export function RailNote({ children }: { children: ReactNode }) {
  return <ListMessage className="px-2 py-1">{children}</ListMessage>;
}

/** Where the rest of a branch is, when the rail shows only some of it: "View all 36 in …". */
export function RailMore({
  href,
  onNavigate,
  children,
}: {
  href: string;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  const onClick = useRailLink({ onNavigate });
  return (
    // Lined up with the icons of the entries above it, past their disclosures.
    <div className="flex min-w-0 pr-2 pl-7.75">
      <QuietLink data-slot="pad-rail-more" href={href} onClick={onClick} className="flex text-xs">
        <span className="min-w-0 truncate">{children}</span>
        <span className="flex-none whitespace-pre"> →</span>
      </QuietLink>
    </div>
  );
}
