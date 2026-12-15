// The one place a note body is rendered: the renderer (TanStack Markdown, pinned) stays behind this
// component, in a chunk of its own loaded with the Read view, so it can be swapped. Raw HTML in a
// body is shown as text and `javascript:` links are dropped by the renderer; the PWA's CSP
// (server/pages.ts) is the second line.
import { Markdown } from "@tanstack/markdown/react";
import { type ReactNode, useMemo } from "react";

import type { ComponentBlock } from "@/shared/components";
import {
  ComponentRenderer,
  elements,
  LinkActions,
  LinkTargets,
  MissingLinks,
  TaskActions,
} from "@/web/components/editor/markdown-elements";
import { highlight } from "@/web/lib/highlight";
import { readNote } from "@/web/lib/note-markdown";

export function NoteMarkdown({
  body,
  onToggle,
  onOpenLink,
  linkTo,
  isMissing,
  renderComponent,
}: {
  body: string;
  /** Ticks or unticks the `n`th task; absent, the boxes are read-only. */
  onToggle?: ((n: number) => void) | undefined;
  /** Follows a link to another note; absent, links are only shown. */
  onOpenLink?: (target: string) => void;
  /** Where a link to another note leads instead, as an address; null for nowhere (lib's LinkTargets). */
  linkTo?: (target: string) => string | null;
  /** Whether a link names no note yet, so following it starts one; absent, none is drawn missing. */
  isMissing?: ((target: string) => boolean) | undefined;
  /** Shows a registered component live; absent (or returning null), it stays a code block. */
  renderComponent?: ((block: ComponentBlock) => ReactNode) | undefined;
}) {
  const { document, editable } = useMemo(() => readNote(body), [body]);
  const actions = useMemo(
    () => (editable && onToggle ? { toggle: onToggle } : null),
    [editable, onToggle],
  );
  return (
    <TaskActions.Provider value={actions}>
      <LinkActions.Provider value={onOpenLink ?? null}>
        <LinkTargets.Provider value={linkTo ?? null}>
          <MissingLinks.Provider value={isMissing ?? null}>
            <ComponentRenderer.Provider value={renderComponent ?? null}>
              <Markdown components={elements} highlighter={highlight}>
                {document}
              </Markdown>
            </ComponentRenderer.Provider>
          </MissingLinks.Provider>
        </LinkTargets.Provider>
      </LinkActions.Provider>
    </TaskActions.Provider>
  );
}
