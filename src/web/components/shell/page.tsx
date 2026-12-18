import { type ReactNode, useEffect, useId, useRef } from "react";

import { Button } from "@/web/components/shell/button";
import { Hint } from "@/web/components/shell/hint";
import { Menu, MenuContent, MenuItem, MoreActionsTrigger } from "@/web/components/shell/menu";
import { UnreadScope } from "@/web/components/shell/offline-notice";
import { SectionLabel } from "@/web/components/shell/section-label";
import { useKeptPlace } from "@/web/hooks/kept-place.hook";
import { ariaKeysOf } from "@/web/lib/keys";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

export const APP = "Scratchpad";

// How wide a page's column grows: a reading sheet (standalone shared page, 960 px), a compact
// list, or the full canvas beside the rail (notes in every layout, the note editor, History,
// Shared, Trash, Settings) so grids, tables, lists and writing stretch naturally on large monitors.
export const WIDTH = {
  reading: "[--column:960px]",
  list: "[--column:840px]",
  wide: "[--column:none]",
} as const;

/** The space between a column's edge and its text: less on a phone. */
export const GUTTER = "[--gutter:1.25rem] max-wide:[--gutter:1rem]";

/**
 * One screen of the app: its header, an optional toolbar, then its body, the one column that
 * scrolls. The three share the column's width and gutter, so their edges line up, and the page
 * itself never scrolls (`h-full`, the shell's row).
 */
export function Page({
  width,
  header,
  toolbar,
  keepPlace,
  className,
  children,
}: {
  width: keyof typeof WIDTH;
  /** A `PageHeader`. */
  header: ReactNode;
  /** A `PageToolbar`, between the header and the body. */
  toolbar?: ReactNode;
  /**
   * What the body's scroll is kept for: a page that unmounts (a note took the canvas) and comes
   * back with the same value returns where it was; another value starts at the top.
   */
  keepPlace?: string;
  className?: string;
  children: ReactNode;
}) {
  const body = useKeptPlace(keepPlace);
  return (
    <main
      data-slot="pad-page"
      className={cn("flex h-full min-h-0 min-w-0 flex-1 flex-col", GUTTER, WIDTH[width])}
    >
      {header}
      {toolbar}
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
        <UnreadScope stale>{children}</UnreadScope>
      </div>
    </main>
  );
}

/** An action in a page's header: a button on a wide screen, a menu item on a phone. */
export type PageAction = {
  value: string;
  label: string;
  /** What a primary one's button shows of `label` (still its name) on a phone, so the title fits. */
  short?: string;
  icon?: ReactNode;
  /** The screen's one main action: a `default` button, kept out of the phone's menu. */
  primary?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  /** Its shortcut, as `Hint` writes it (`"Ctrl+Alt+N"`), shown on hover and said to a reader. */
  keys?: string;
};

/**
 * A page's header: its breadcrumbs, then a row of what leads it (the rail's toggle, or a way back),
 * its title and its actions. The title is the page's `h1`: it names the tab (`document.title`) and takes
 * focus on arrival, so a screen reader says where the person landed. Below `wide`, every action
 * but the primary one folds into one "More actions" menu, which a 320 px row has room for.
 */
export function PageHeader({
  title,
  leading,
  breadcrumbs,
  actions = [],
  onAction,
}: {
  title: string;
  /** A `RailToggle`, or an `IconButton` back. */
  leading?: ReactNode;
  /** Where the page sits, on a line above its title: quiet links. */
  breadcrumbs?: ReactNode;
  actions?: PageAction[];
  onAction?: (value: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Always after the app's own name (index.html's <title>), never after another page's, and
    // taken back only while it is still this page's.
    const mine = `${title} · ${APP}`;
    document.title = mine;
    return () => {
      if (document.title === mine) document.title = APP;
    };
  }, [title]);
  // A page that arrives because the person is typing (the rail's search brings the notes back)
  // leaves the field its focus, or the next key would be lost.
  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
    heading.current?.focus();
  }, []);

  const primary = actions.filter((a) => a.primary);
  const rest = actions.filter((a) => !a.primary);
  const button = (a: PageAction) => {
    const whole = (
      <>
        {a.icon}
        {a.label}
      </>
    );
    const b = (
      <Button
        key={a.value}
        variant={a.primary ? "default" : "outline"}
        destructive={a.destructive}
        disabled={a.disabled}
        aria-label={a.short && a.label}
        aria-keyshortcuts={a.keys && ariaKeysOf(a.keys)}
        onClick={() => onAction?.(a.value)}
      >
        {a.short ? <span className="contents max-wide:hidden">{whole}</span> : whole}
        {a.short && <span className="wide:hidden">{a.short}</span>}
      </Button>
    );
    return a.keys ? (
      <Hint key={a.value} label={a.label} keys={a.keys}>
        {b}
      </Hint>
    ) : (
      b
    );
  };

  return (
    <header
      data-slot="pad-page-header"
      className="flex aligned-column flex-col gap-1 pt-3.5 pb-2.5 max-wide:pt-2.5 max-wide:pb-2"
    >
      {breadcrumbs && <nav aria-label={t.shell.breadcrumbs}>{breadcrumbs}</nav>}
      <div className="flex min-w-0 items-center gap-2">
        {leading}
        <h1
          ref={heading}
          tabIndex={-1}
          className="min-w-0 flex-1 truncate text-title font-bold outline-none max-wide:text-base"
        >
          {title}
        </h1>
        {rest.length > 0 && (
          <div className="flex flex-none items-center gap-1 max-wide:hidden">
            {rest.map(button)}
          </div>
        )}
        {primary.map(button)}
        {rest.length > 0 && (
          <Menu onAction={onAction}>
            <MoreActionsTrigger className="wide:hidden" />
            <MenuContent align="end" className="w-auto min-w-48">
              {rest.map(({ value, label, icon, destructive, disabled }) => (
                <MenuItem key={value} value={value} destructive={destructive} disabled={disabled}>
                  {icon}
                  {label}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        )}
      </div>
    </header>
  );
}

/**
 * The row under a page's header that shapes what it lists: its filter tracks, tag chips and
 * layout picker. Rows wrap, so nothing scrolls sideways on a phone; a hairline closes it off.
 */
export function PageToolbar({
  className,
  ...props
}: React.ComponentProps<"fieldset"> & { "aria-label": string }) {
  return (
    <fieldset
      data-slot="pad-page-toolbar"
      className={cn(
        "flex aligned-column min-w-0 flex-col gap-2 border-b border-border pb-3 max-wide:gap-1.5 max-wide:pb-2",
        className,
      )}
      {...props}
    />
  );
}

/**
 * A part of a page: a small uppercase label, what the part is for, then its content. A region
 * named by its label, for a screen reader's list of them.
 */
export function PageSection({
  id,
  title,
  description,
  children,
}: {
  /** Names its heading's id; one of its own when left out. */
  id?: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const own = useId();
  id ??= own;
  return (
    <section
      data-slot="pad-page-section"
      aria-labelledby={`${id}-heading`}
      className="flex flex-col gap-3"
    >
      <SectionLabel id={`${id}-heading`}>{title}</SectionLabel>
      {description && <p className="text-caption text-muted-foreground">{description}</p>}
      {children}
    </section>
  );
}
