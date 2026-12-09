import { type ReactNode, useId } from "react";

import { ListMessage } from "@/web/components/shell/list-message";
import { Row } from "@/web/components/shell/row";
import { SectionLabel } from "@/web/components/shell/section-label";
import { useWorkspace } from "@/web/components/shell/workspace-rail";
import { opensElsewhere } from "@/web/lib/routes";
import { cn } from "@/web/lib/utils";

// The parts inside the workspace rail (workspace-rail.tsx): its groups, its places, its actions.

/**
 * A labelled part of the rail (Views, Pages), a group named by its label; or the unlabelled first
 * one (Home), a plain block, since a group without a name says nothing.
 */
export function RailGroup({ label, children }: { label?: string; children: ReactNode }) {
  const id = useId();
  const Group = label ? "fieldset" : "div";
  return (
    <Group
      data-slot="pad-rail-group"
      aria-labelledby={label ? id : undefined}
      className="flex min-w-0 flex-col gap-0.5"
    >
      {label && (
        <SectionLabel id={id} render={<div />} className="px-2 pt-0.5 pb-1">
          {label}
        </SectionLabel>
      )}
      {children}
    </Group>
  );
}

const ITEM =
  "flex min-h-7.5 w-full min-w-0 items-center gap-2 px-2 text-left text-sm data-current:font-semibold";

/**
 * What a rail item shows: its icon, its name, and how many it holds, in quiet figures. The count
 * is the place's description (`countId`), not part of its name, which stays the same as it moves.
 */
function ItemInside({
  icon,
  count,
  countId,
  menu = false,
  children,
}: {
  icon: ReactNode;
  count?: number | undefined;
  countId?: string;
  /** A menu beside it, which takes the count's place when shown (mouse only). */
  menu?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <span
        aria-hidden
        className="flex flex-none text-muted-foreground group-data-current/row:text-primary [&_svg]:size-4"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && (
        <span
          id={countId}
          aria-hidden
          data-slot="pad-rail-count"
          className={cn(
            "flex-none text-xs font-normal text-muted-foreground tabular-nums",
            menu &&
              "desktop-mouse:group-hover/row:invisible desktop-mouse:group-focus-within/row:invisible desktop-mouse:group-has-data-open/row:invisible",
          )}
        >
          {count}
        </span>
      )}
    </>
  );
}

// Deep trees stop indenting past a few levels, so the rail keeps room for the name.
const depthOf = (depth: number) => ({ "--depth": Math.min(depth, 4) }) as React.CSSProperties;

/** A word in a rail tree under its rows ("only the latest are shown"), indented as they are. */
export function RailNote({ depth = 0, children }: { depth?: number; children: ReactNode }) {
  return (
    <ListMessage
      style={depthOf(depth)}
      className="py-1 pr-2 pl-[calc(var(--depth)*0.75rem+0.5rem)]"
    >
      {children}
    </ListMessage>
  );
}

/**
 * A place in the rail: its icon, its name, and how many it holds, every count in the same quiet
 * muted figures. A `Row` drawn as a link: the page open now is `current`, said as
 * `aria-current="page"` and drawn as the open row is. Its `href` is the real address; its
 * `onClick` routes inside the app (`preventDefault`, then `go()`), as the footer's links do.
 * Going somewhere closes the drawer.
 *
 * In a tree (the pages), `depth` indents it, `before` holds what opens it (a `DisclosureButton`)
 * and `after` its menu ("Options for …"), each beside the link, since a link can't hold a button.
 */
export function RailItem({
  href,
  icon,
  count,
  current = false,
  depth,
  before,
  after,
  className,
  children,
  onClick,
  onNavigate,
  ...props
}: React.ComponentProps<"a"> & {
  href: string;
  /** Goes there inside the app, on a plain click; one asking for a new tab is the browser's. */
  onNavigate?: () => void;
  icon: ReactNode;
  count?: number | undefined;
  current?: boolean;
  depth?: number;
  before?: ReactNode;
  after?: ReactNode;
}) {
  const { closeDrawer } = useWorkspace();
  const countId = useId();
  const link = {
    href,
    "data-slot": "pad-rail-item",
    "aria-current": current ? ("page" as const) : undefined,
    "aria-describedby": count === undefined ? undefined : countId,
    onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      // A click that opens the link in another tab or window leaves this page where it is.
      if (opensElsewhere(event)) return;
      if (onNavigate) {
        event.preventDefault();
        onNavigate();
      }
      closeDrawer();
    },
    ...props,
  };
  const inside = (
    <ItemInside icon={icon} count={count} countId={countId} menu={!!after}>
      {children}
    </ItemInside>
  );
  if (depth === undefined && !before && !after)
    return (
      <Row current={current} render={<a {...link} />} className={cn(ITEM, "focus-ring", className)}>
        {inside}
      </Row>
    );
  // The entry is the row, so its surface and edge take in the disclosure and the menu too.
  return (
    <Row
      current={current}
      data-slot="pad-rail-entry"
      style={depthOf(depth ?? 0)}
      className="relative flex min-w-0 items-center gap-0.5 pl-[calc(var(--depth)*0.75rem)]"
    >
      {before}
      <a
        {...link}
        className={cn(
          ITEM,
          "rounded-lg focus-ring-inset group-data-current/row:font-semibold",
          className,
        )}
      >
        {inside}
      </a>
      {/* With a mouse the menu shows on hover or focus, over the count, so every count in the
          rail ends at the same edge; a touch screen keeps it beside the count, always there. */}
      {after && (
        <span className="flex flex-none items-center desktop-mouse:absolute desktop-mouse:inset-y-0 desktop-mouse:right-1">
          {after}
        </span>
      )}
    </Row>
  );
}

/**
 * An action in the rail drawn as its places are (Export): a `Row` as a button, for what runs
 * rather than goes somewhere.
 */
export function RailButton({
  icon,
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & { icon: ReactNode }) {
  return (
    <Row
      render={<button type="button" data-slot="pad-rail-button" {...props} />}
      className={cn(ITEM, "focus-ring disabled:opacity-50", className)}
    >
      <ItemInside icon={icon}>{children}</ItemInside>
    </Row>
  );
}
