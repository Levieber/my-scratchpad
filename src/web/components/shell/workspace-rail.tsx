import { MenuIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { createContext, type ReactNode, use, useEffect, useId, useMemo, useState } from "react";

import { Dialog, DialogContent } from "@/web/components/shell/dialog";
import { DisclosureButton } from "@/web/components/shell/disclosure-button";
import { Row } from "@/web/components/shell/row";
import { SectionLabel } from "@/web/components/shell/section-label";
import { useWide } from "@/web/hooks/wide.hook";
import { cn } from "@/web/lib/utils";

type RailState = {
  /** Hidden on a wide screen, for focus on the page. */
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  /** Open as a drawer over the page, on a phone. */
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
};

const Rail = createContext<RailState | undefined>(undefined);

const useRail = () => {
  const rail = use(Rail);
  if (!rail) throw new Error("The workspace rail's parts go inside a Workspace.");
  return rail;
};

/**
 * The app's frame: the workspace rail beside the page. It holds whether the rail is collapsed (a
 * wide screen) or open as a drawer (a phone), which the rail and its toggle in the page's header
 * both read.
 */
export function Workspace({ className, children }: { className?: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const state = useMemo(
    () => ({ collapsed, setCollapsed, drawerOpen, setDrawerOpen }),
    [collapsed, drawerOpen],
  );
  return (
    <Rail value={state}>
      <div data-slot="pad-workspace" className={cn("flex h-full min-h-0 min-w-0", className)}>
        {children}
      </div>
    </Rail>
  );
}

/**
 * The workspace rail: capture and search at the top (`header`), the navigation that scrolls
 * (`children`: `RailGroup`s), the utility links under it (`utilities`), then status and the theme
 * (`footer`). Beside the page from `wide` up, collapsible (hidden, not unmounted, so its scroll
 * and open pages stay); a drawer behind the header's ☰ below, as a modal dialog (focus kept
 * inside, Escape and a tap outside close it).
 */
export function WorkspaceRail({
  header,
  utilities,
  footer,
  children,
}: {
  header?: ReactNode;
  utilities?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { collapsed, drawerOpen, setDrawerOpen } = useRail();
  const wide = useWide();
  // A drawer left open while the window widens would stay modal over a page the rail now sits by.
  useEffect(() => {
    if (wide) setDrawerOpen(false);
  }, [wide, setDrawerOpen]);

  const body = (
    <aside
      data-slot="pad-rail"
      aria-label="Workspace"
      hidden={wide && collapsed}
      className="flex h-full min-h-0 w-62 flex-none flex-col border-r border-border bg-rail max-wide:w-full"
    >
      {header && <div className="flex flex-none flex-col gap-2.5 p-3 pb-2.5">{header}</div>}
      <nav aria-label="Workspace navigation" className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-2 pt-0.5 pb-3">
          {children}
        </div>
        {utilities && (
          <div className="flex flex-none flex-col border-t border-border px-2 py-1.5">
            {utilities}
          </div>
        )}
      </nav>
      {footer && (
        <div className="flex flex-none items-center justify-between gap-2 border-t border-border px-3.5 py-2 text-xs text-muted-foreground">
          {footer}
        </div>
      )}
    </aside>
  );

  if (wide) return body;
  return (
    <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
      <DialogContent
        aria-label="Workspace"
        showCloseButton={false}
        className="top-0 left-0 block h-dvh w-68 max-w-[85vw] translate-x-0 translate-y-0 rounded-none p-0 ring-0 data-open:slide-in-from-left"
      >
        {body}
      </DialogContent>
    </Dialog>
  );
}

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

/**
 * A place in the rail: its icon, its name, and how many it holds, every count in the same quiet
 * muted figures. A `Row` drawn as a link: the page open now is `current`, said as
 * `aria-current="page"` and drawn as the open row is. Its `href` is the real address; its
 * `onClick` routes inside the app (`preventDefault`, then `go()`), as the footer's links do.
 * Going somewhere closes the drawer.
 */
export function RailItem({
  href,
  icon,
  count,
  current = false,
  className,
  children,
  onClick,
  ...props
}: React.ComponentProps<"a"> & {
  href: string;
  icon: ReactNode;
  count?: number;
  current?: boolean;
}) {
  const { setDrawerOpen } = useRail();
  return (
    <Row
      current={current}
      render={
        <a
          href={href}
          data-slot="pad-rail-item"
          aria-current={current ? "page" : undefined}
          onClick={(event) => {
            onClick?.(event);
            setDrawerOpen(false);
          }}
          {...props}
        />
      }
      className={cn(
        "flex min-h-7.5 w-full items-center gap-2 px-2 text-left text-sm focus-ring data-current:font-semibold",
        className,
      )}
    >
      <span
        aria-hidden
        className="flex flex-none text-muted-foreground group-data-current/row:text-primary [&_svg]:size-4"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && (
        <span
          data-slot="pad-rail-count"
          className="flex-none text-xs font-normal text-muted-foreground tabular-nums"
        >
          {count}
        </span>
      )}
    </Row>
  );
}

/**
 * What leads a page's header while the rail is beside it: on a wide screen it hides or shows the
 * rail, on a phone it opens the drawer (☰).
 */
export function RailToggle() {
  const { collapsed, setCollapsed, drawerOpen, setDrawerOpen } = useRail();
  if (!useWide())
    return (
      <DisclosureButton
        aria-label="Open navigation"
        aria-expanded={drawerOpen}
        onClick={() => setDrawerOpen(true)}
      >
        <MenuIcon />
      </DisclosureButton>
    );
  return (
    <DisclosureButton
      label={collapsed ? "Show sidebar" : "Hide sidebar"}
      aria-expanded={!collapsed}
      onClick={() => setCollapsed(!collapsed)}
    >
      {collapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
    </DisclosureButton>
  );
}
