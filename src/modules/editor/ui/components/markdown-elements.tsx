import type { MarkdownComponents } from "@tanstack/markdown/react";
import { LockIcon } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  createElement,
  type JSX,
  type ReactNode,
  useContext,
} from "react";

import {
  COMPONENT_TAG,
  type RenderedBlock,
  TASK_TAG,
} from "@/modules/blocks/ui/helpers/note-markdown";
import { codeBlock, sectionHeading } from "@/modules/editor/ui/components/reading-tools";
import { fileIdIn, filePath } from "@/modules/files/domain/files";
import { FileLink } from "@/modules/files/ui/components/file-link";
import { NoteFile } from "@/modules/files/ui/components/note-file";
import { NoteImage } from "@/modules/files/ui/components/note-image";
import { FILE_TAG, type FileProps } from "@/modules/files/ui/helpers/file-blocks";
import { NoteFilesContext } from "@/modules/files/ui/helpers/note-files";
import { NOTE_LINK_TAG } from "@/modules/notes/ui/helpers/note-links";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";

/** What the Read view lets a reader do to the note; null when its boxes can't be mapped to lines. */
export const TaskActions = createContext<{ toggle: (n: number) => void } | null>(null);

/** Following a link to another note; null where links are only shown (a card's glimpse). */
export const LinkActions = createContext<((target: string) => void) | null>(null);

/**
 * Where a link to another note leads as an address (a shared note's page leads to the pages of
 * the notes shared too), or null when it leads nowhere; absent, links open notes in the app.
 */
export const LinkTargets = createContext<((target: string) => string | null) | null>(null);

/** Whether a link names no note yet (the server's answer); null where none is drawn missing. */
export const MissingLinks = createContext<((target: string) => boolean) | null>(null);

/** Showing a registered component block live; null where it stays the code block it was written as. */
export const ComponentRenderer = createContext<((block: RenderedBlock) => ReactNode) | null>(null);

const PRE =
  "my-2 overflow-x-auto rounded-md bg-muted p-3 font-mono text-sm tab-4 [&>code]:bg-transparent [&>code]:p-0 [&_.th-command]:text-primary [&_.th-comment]:text-muted-foreground [&_.th-comment]:italic [&_.th-deleted]:text-destructive [&_.th-function]:font-semibold [&_.th-heading]:font-semibold [&_.th-inserted]:text-success [&_.th-keyword]:text-primary [&_.th-literal]:text-destructive [&_.th-meta]:text-muted-foreground [&_.th-number]:text-destructive [&_.th-string]:text-success [&_.th-tag]:text-primary [&_.th-type]:font-semibold";

function ComponentBlockElement(props: { "data-block": string; "data-source": string }) {
  const render = useContext(ComponentRenderer);
  if (render) {
    const rendered = render(JSON.parse(props["data-block"]) as RenderedBlock);
    if (rendered !== null && rendered !== undefined) return rendered;
  }
  return (
    <pre className={PRE}>
      <code>{props["data-source"]}</code>
    </pre>
  );
}

type TaskProps = { "data-index": string; "data-checked": string; "aria-label": string };

function TaskBox(props: TaskProps) {
  const actions = useContext(TaskActions);
  const n = Number(props["data-index"]);
  return (
    <Checkbox
      className="mr-1.5 inline-flex size-6 align-middle"
      aria-label={props["aria-label"] || t.editor.item(n + 1)}
      value={props["data-checked"] === "true"}
      disabled={!actions}
      onValueChange={() => actions?.toggle(n)}
    />
  );
}

/** Goes to the part of the note `href` (`#its-id`) names, looking in the note the link is in first. */
function goToPart(from: HTMLElement, href: string) {
  let part: HTMLElement | null = null;
  for (let el = from.parentElement; el && !part; el = el.parentElement)
    part = el.querySelector<HTMLElement>(`[id="${CSS.escape(href.slice(1))}"]`);
  if (!part) return;
  part.scrollIntoView({ block: "start" });
  // The keyboard and a screen reader go on from there, as after following a link.
  if (!part.matches("a, button")) part.tabIndex = -1;
  part.focus({ preventScroll: true });
}

const LINK = "rounded-sm text-primary underline underline-offset-2 focus-ring";

// A link within the note (a heading, a footnote) is a button: as an address it would take the place
// of a share link's secret, which is after the `#` too.
function PartLink({ href, children, ...props }: ComponentProps<"a"> & { href: string }) {
  return (
    <button
      {...(props as ComponentProps<"button">)}
      type="button"
      // A footnote's number is one digit in a `sup`: a finger's size, without pushing the lines apart.
      className={`${LINK} min-h-6 min-w-6 cursor-pointer in-[sup]:-my-2 in-[sup]:leading-none`}
      onClick={(e) => goToPart(e.currentTarget, href)}
    >
      {children}
    </button>
  );
}

// Addresses in a note are the note's author's; they open outside the app and learn nothing of it.
function Link({ href, children, ...props }: ComponentProps<"a">) {
  const files = useContext(NoteFilesContext);
  const id = fileIdIn(href);
  if (files?.read && id)
    return (
      <FileLink id={id} files={files} read={files.read} className={LINK}>
        {children}
      </FileLink>
    );
  if (href?.startsWith("#"))
    return (
      <PartLink {...props} href={href}>
        {children}
      </PartLink>
    );
  return (
    <a {...props} href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {children}
    </a>
  );
}

const DOTTED = "rounded-sm underline decoration-dotted underline-offset-2 focus-ring";
const MISSING_HINT = t.editor.createLinked;

// A link to another note opens it here, unlike an address: dotted, to tell the two apart.
function NoteLink({
  "data-target": target,
  children,
}: {
  "data-target": string;
  children?: ReactNode;
}) {
  const open = useContext(LinkActions);
  const linkTo = useContext(LinkTargets);
  const missing = useContext(MissingLinks);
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
      className={`${DOTTED} cursor-pointer ${absent ? "text-muted-foreground" : "text-primary"}`}
      onClick={() => open(target)}
    >
      {children}
      {absent && <span className="sr-only"> ({MISSING_HINT})</span>}
    </button>
  );
  return absent ? <Hint label={MISSING_HINT}>{button}</Hint> : button;
}

// An image from elsewhere would load from wherever the body points (the CSP allows only this site):
// a link to it says what it is without fetching it.
function Image({ src, alt }: ComponentProps<"img">) {
  const files = useContext(NoteFilesContext);
  const id = fileIdIn(src);
  // A visitor is told only of the files the link shows.
  if (files && id && (!files.read || files.find(id))) return <NoteImage id={id} alt={alt ?? ""} />;
  return <Link href={typeof src === "string" ? src : undefined}>{alt || t.editor.image}</Link>;
}

function FileElement(props: FileProps) {
  const { "data-id": id, "data-label": label } = props;
  return <NoteFile {...props} named={<Link href={filePath(id)}>{label || t.editor.image}</Link>} />;
}

/** The element the renderer asked for, with the app's styling in place of none. */
const styled =
  (tag: keyof JSX.IntrinsicElements, className: string) => (props: Record<string, unknown>) =>
    createElement(tag, { ...props, className });

// Wide tables scroll on their own rather than pushing the page sideways.
function Table(props: ComponentProps<"table">) {
  return (
    <div className="my-2 overflow-x-auto">
      <table {...props} className="border-collapse text-sm" />
    </div>
  );
}

/** Each element the renderer emits, styled with the app's tokens; keys are tag names. */
export const elements: MarkdownComponents = {
  h1: styled("h1", "mt-5 mb-2 text-2xl font-bold first:mt-0"),
  h2: sectionHeading("h2", "mt-5 mb-2 text-xl font-bold first:mt-0"),
  h3: sectionHeading("h3", "mt-4 mb-1.5 text-lg font-semibold first:mt-0"),
  h4: styled("h4", "mt-4 mb-1.5 font-semibold first:mt-0"),
  h5: styled("h5", "mt-3 mb-1 font-semibold first:mt-0"),
  h6: styled("h6", "mt-3 mb-1 font-semibold text-muted-foreground first:mt-0"),
  p: styled("p", "my-2"),
  // In a bulleted list a task's box stands in for its bullet; a numbered one keeps its numbers.
  ul: styled(
    "ul",
    "my-2 list-disc pl-6 [&_ul]:my-0.5 [&>li:has(>[data-slot=pad-checkbox])]:list-none [&>li:has(>p>[data-slot=pad-checkbox])]:list-none",
  ),
  ol: styled("ol", "my-2 list-decimal pl-6 [&_ol]:my-0.5"),
  li: styled("li", "my-0.5"),
  blockquote: styled(
    "blockquote",
    "my-2 border-l-3 border-primary pl-3.5 text-muted-foreground italic",
  ),
  // Highlighted tokens (blocks/ui/helpers/highlight.ts) in the palette, so they follow light and dark.
  pre: codeBlock(PRE),
  code: styled("code", "rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.9em]"),
  table: Table,
  th: styled("th", "border border-border bg-muted px-2 py-1 text-left font-semibold"),
  td: styled("td", "border border-border px-2 py-1"),
  hr: styled("hr", "my-4 border-border"),
  a: Link,
  img: Image,
  [TASK_TAG]: TaskBox,
  [NOTE_LINK_TAG]: NoteLink,
  [FILE_TAG]: FileElement,
  [COMPONENT_TAG]: ComponentBlockElement,
};
