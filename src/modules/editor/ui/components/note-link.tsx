import { LockIcon } from "lucide-react";
import { createContext, type ReactNode, useContext, useId } from "react";

import { BUSY_DIM, busyAttrs } from "@/shared/ui/components/messages/busy";
import { LoadingBar, useLoadingPhase } from "@/shared/ui/components/messages/loading-bar";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useWorking } from "@/shared/ui/hooks/working.hook";

/**
 * Following a link to another note, given the id the link has on the page; null where links are
 * only shown (a card's glimpse).
 */
export const LinkActions = createContext<((target: string, link: string) => void) | null>(null);

/** The link being followed, by that id, while which note it opens isn't known. */
export const WaitingLink = createContext<string | null>(null);

/**
 * Where a link to another note leads as an address (a shared note's page leads to the pages of
 * the notes shared too), or null when it leads nowhere; absent, links open notes in the app.
 */
export const LinkTargets = createContext<((target: string) => string | null) | null>(null);

/** Whether a link names no note yet (the server's answer); null where none is drawn missing. */
export const MissingLinks = createContext<((target: string) => boolean) | null>(null);

const DOTTED = "rounded-sm underline decoration-dotted underline-offset-2 focus-ring";
const MISSING_HINT = t.editor.createLinked;

// A link to another note opens it here, unlike an address: dotted, to tell the two apart.
export function NoteLink({
  "data-target": target,
  children,
}: {
  "data-target": string;
  children?: ReactNode;
}) {
  const open = useContext(LinkActions);
  const linkTo = useContext(LinkTargets);
  const missing = useContext(MissingLinks);
  const id = useId();
  const waiting = useContext(WaitingLink) === id;
  const phase = useLoadingPhase(waiting);
  useWorking(waiting);
  const look = `${DOTTED} text-primary`;
  if (linkTo) {
    const href = linkTo(target);
    // A tap target of its own height, as the app's small links are.
    if (href)
      return (
        <a href={href} className={`${look} inline-block min-h-6`}>
          {children}
        </a>
      );
    // Not shared, or no such note: the same to a reader, who learns nothing of either.
    return (
      <span className="text-muted-foreground">
        {children}
        <LockIcon className="ml-0.5 inline size-3 align-[-1px]" aria-hidden />
        <span className="sr-only"> {t.visitor.notShared}</span>
      </span>
    );
  }
  if (!open) return <span className={look}>{children}</span>;
  const absent = missing?.(target) ?? false;
  const button = (
    <button
      type="button"
      {...busyAttrs(waiting)}
      aria-disabled={waiting || undefined}
      className={cn(
        DOTTED,
        BUSY_DIM,
        "relative cursor-pointer data-busy:cursor-progress",
        absent ? "text-muted-foreground" : "text-primary",
      )}
      onClick={waiting ? undefined : () => open(target, id)}
    >
      {children}
      <LoadingBar phase={phase} className="bottom-0" />
      {absent && <span className="sr-only"> ({MISSING_HINT})</span>}
    </button>
  );
  return absent ? <Hint label={MISSING_HINT}>{button}</Hint> : button;
}
