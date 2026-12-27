import { type ReactNode, useEffect, useId, useRef } from "react";

import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { type PageAction, PageActions } from "@/shared/ui/components/frame/page-actions";
import { PageBody } from "@/shared/ui/components/frame/page-body";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useTitle } from "@/shared/ui/hooks/title.hook";

// How wide a page's column grows: a shared note's sheet (760 px for prose, 960 px with tables and
// views in it), a compact list, or the full canvas beside the rail (notes in every layout, the note editor, History,
// Shared, Trash, Settings) so grids, tables, lists and writing stretch naturally on large monitors.
export const WIDTH = {
  prose: "[--column:760px]",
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
  keepPlace?: string | (() => string);
  className?: string;
  children: ReactNode;
}) {
  return (
    <main
      data-slot="pad-page"
      className={cn("flex h-full min-h-0 min-w-0 flex-1 flex-col", GUTTER, WIDTH[width])}
    >
      {header}
      {toolbar}
      <PageBody keepPlace={keepPlace} className={className}>
        {children}
      </PageBody>
    </main>
  );
}

/**
 * A page's header: its breadcrumbs, then a row of what leads it (the rail's toggle, or a way back),
 * its title and its actions. The title is the page's `h1`: it names the tab (`document.title`) and takes
 * focus on arrival, so a screen reader says where the person landed.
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
  useTitle(title);
  // A page that arrives because the person is typing (the rail's search brings the notes back)
  // leaves the field its focus, or the next key would be lost.
  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
    heading.current?.focus();
  }, []);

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
        <PageActions actions={actions} onAction={onAction} />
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
        "flex aligned-column min-w-0 flex-col gap-2 border-b border-border pb-3 max-wide:gap-1.5 max-wide:pb-3",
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
