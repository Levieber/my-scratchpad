import { type ReactNode, useId } from "react";

import { opensElsewhere } from "@/app/ui/helpers/routes";
import { Row } from "@/shared/ui/components/content/row";
import { RailCount } from "@/shared/ui/components/frame/rail-group";
import { useWorkspace } from "@/shared/ui/components/frame/workspace-rail";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { cn } from "@/shared/ui/helpers/utils";

// The parts inside the workspace rail (workspace-rail.tsx): its places, its actions. Its groups are in
// rail-group.tsx, its tree in rail-branch.tsx.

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
      <span data-slot="pad-rail-name" className="min-w-0 flex-1 truncate">
        {children}
      </span>
      {count !== undefined && (
        <RailCount
          id={countId}
          className={
            menu
              ? "desktop-mouse:group-hover/row:invisible desktop-mouse:group-focus-within/row:invisible desktop-mouse:group-has-data-open/row:invisible"
              : undefined
          }
        >
          {count}
        </RailCount>
      )}
    </>
  );
}

/**
 * A click on a link in the rail: it goes there inside the app (`onNavigate`) and closes the
 * drawer. One asking for another tab or window is the browser's, and leaves this page where it is.
 */
export function useRailLink({
  onClick,
  onNavigate,
}: {
  onClick?: React.MouseEventHandler<HTMLAnchorElement> | undefined;
  onNavigate?: (() => void) | undefined;
}) {
  const { closeDrawer } = useWorkspace();
  return (event: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (opensElsewhere(event)) return;
    if (onNavigate) {
      event.preventDefault();
      onNavigate();
    }
    closeDrawer();
  };
}

/** Whether a rail item's name is cut short in the rail. */
const isCut = (item: Element) => {
  const name = item.querySelector("[data-slot=pad-rail-name]");
  return name !== null && name.scrollWidth > name.clientWidth;
};

/**
 * A place in the rail: its icon, its name, and how many it holds, every count in the same quiet
 * muted figures. A `Row` drawn as a link: the page open now is `current`, said as
 * `aria-current="page"` and drawn as the open row is. Its `href` is the real address; its
 * `onClick` routes inside the app (`preventDefault`, then `go()`), as the footer's links do.
 * Going somewhere closes the drawer.
 *
 * In a tree (the pages, in `RailBranch`es), `before` holds what opens it (a `DisclosureButton`)
 * and `after` its menu ("Options for …"), each beside the link, since a link can't hold a button.
 * Its name is whole in a hint, on hover and focus, while such an entry cuts it short.
 */
export function RailItem({
  href,
  icon,
  count,
  current = false,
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
  before?: ReactNode;
  after?: ReactNode;
  children: string;
}) {
  const countId = useId();
  const follow = useRailLink({ onClick, onNavigate });
  const link = {
    href,
    "data-slot": "pad-rail-item",
    "aria-current": current ? ("page" as const) : undefined,
    "aria-describedby": count === undefined ? undefined : countId,
    onClick: follow,
    ...props,
  };
  const inside = (
    <ItemInside icon={icon} count={count} countId={countId} menu={!!after}>
      {children}
    </ItemInside>
  );
  if (!before && !after)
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
      className="relative flex min-w-0 items-center gap-0.5"
    >
      {before}
      {/* Beside the rail, so it never covers the rows around it. */}
      <Hint label={children} side="right" when={isCut}>
        <a
          {...link}
          className={cn(
            ITEM,
            "rounded-lg focus-ring-inset group-data-current/row:font-semibold",
            // What opens it brings room of its own, which a deep name needs more.
            before && "pl-1",
            className,
          )}
        >
          {inside}
        </a>
      </Hint>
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
