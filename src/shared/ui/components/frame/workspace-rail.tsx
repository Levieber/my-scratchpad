import { MenuIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { createContext, type ReactNode, use, useEffect, useMemo, useState } from "react";

import { DisclosureButton } from "@/shared/ui/components/controls/disclosure-button";
import { Dialog, DialogContent } from "@/shared/ui/components/overlays/dialog";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useWide } from "@/shared/ui/hooks/wide.hook";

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
 * What a page needs of the frame: whether the rail sits beside it now (a wide screen, not
 * collapsed), so the page leads with what the rail would have offered (New); and closing the
 * drawer, for an action in it that goes somewhere without being a `RailItem` (New, Export).
 */
export function useWorkspace() {
  const { collapsed, setDrawerOpen } = useRail();
  const wide = useWide();
  return {
    railBeside: wide && !collapsed,
    inDrawer: !wide,
    closeDrawer: () => setDrawerOpen(false),
  };
}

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
      <div
        data-slot="pad-workspace"
        // Positioned so absolutely placed descendants (such as `sr-only` spans) never escape
        // `overflow-hidden` and stretch the outer viewport.
        className={cn("relative flex h-full min-h-0 min-w-0 overflow-hidden", className)}
      >
        {children}
      </div>
    </Rail>
  );
}

// What stays put above and below the places keeps the gutter of their scrollbar, as aligned-column
// does for a page's header, so every row and count in the rail lines up.
const BESIDE_PLACES =
  "flex flex-none flex-col overflow-hidden scrollbar-gutter-stable px-2 short:overflow-visible";

/**
 * The workspace rail: capture and search at the top (`header`), the navigation, and status and the
 * theme under it (`footer`). In the navigation the places that grow (`children`: `RailGroup`s)
 * scroll, between the first (`lead`: Home) and the utility links (`utilities`), which stay put;
 * in a window too short to leave them room, it scrolls as one. Beside the page from `wide` up,
 * collapsible (hidden, not unmounted, so its scroll and open pages stay); a drawer behind the
 * header's ☰ below, as a modal dialog (focus kept inside, Escape and a tap outside close it).
 */
export function WorkspaceRail({
  header,
  lead,
  utilities,
  footer,
  children,
}: {
  header?: ReactNode;
  lead?: ReactNode;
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
      aria-label={t.shell.workspace}
      hidden={wide && collapsed}
      className="flex h-full min-h-0 w-62 flex-none flex-col overflow-hidden border-r border-border bg-rail max-wide:w-full"
    >
      {header && <div className="flex flex-none flex-col gap-2.5 p-3 pb-2.5">{header}</div>}
      <nav
        aria-label={t.shell.workspaceNavigation}
        className="relative flex min-h-0 flex-1 flex-col short:overflow-y-auto short:scrollbar-gutter-stable"
      >
        {lead && <div className={cn(BESIDE_PLACES, "pt-1 pb-2")}>{lead}</div>}
        <div
          data-slot="pad-rail-groups"
          className="relative flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto scrollbar-gutter-stable px-2 pt-1.5 pb-2 short:flex-none short:overflow-visible"
        >
          {children}
        </div>
        {utilities && (
          <div className={cn(BESIDE_PLACES, "border-t border-border py-1.5 short:mt-auto")}>
            {utilities}
          </div>
        )}
      </nav>
      {footer && (
        <footer className="flex flex-none flex-col gap-1 border-t border-border px-3.5 py-2 text-xs text-muted-foreground">
          {footer}
        </footer>
      )}
    </aside>
  );

  if (wide) return body;
  return (
    <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
      <DialogContent
        aria-label={t.shell.workspace}
        showCloseButton={false}
        className="top-0 left-0 block h-dvh w-68 max-w-[85vw] translate-x-0 translate-y-0 rounded-none p-0 ring-0 data-open:zoom-in-100 data-open:slide-in-from-left"
      >
        {body}
      </DialogContent>
    </Dialog>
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
        aria-label={t.shell.openNavigation}
        aria-expanded={drawerOpen}
        onClick={() => setDrawerOpen(true)}
      >
        <MenuIcon />
      </DisclosureButton>
    );
  return (
    <DisclosureButton
      label={collapsed ? t.shell.showSidebar : t.shell.hideSidebar}
      aria-expanded={!collapsed}
      onClick={() => setCollapsed(!collapsed)}
    >
      {collapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
    </DisclosureButton>
  );
}
