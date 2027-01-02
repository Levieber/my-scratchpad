// The one place a note body is rendered: the renderer (TanStack Markdown, pinned) stays behind this
// component, in a chunk of its own loaded with the Read view, so it can be swapped. Raw HTML in a
// body is shown as text and `javascript:` links are dropped by the renderer; the PWA's CSP
// (app/server/pages.ts) is the second line.
import { Markdown } from "@tanstack/markdown/react";
import { Fragment, type ReactNode, useMemo } from "react";

import { highlight } from "@/modules/blocks/ui/helpers/highlight";
import { readNote, type RenderedBlock } from "@/modules/blocks/ui/helpers/note-markdown";
import { ConflictBlock } from "@/modules/editor/ui/components/conflict-block";
import {
  ComponentRenderer,
  elements,
  TaskActions,
} from "@/modules/editor/ui/components/markdown-elements";
import {
  LinkActions,
  LinkTargets,
  MissingLinks,
  WaitingLink,
} from "@/modules/editor/ui/components/note-link";
import { Reading, type ReadingTools } from "@/modules/editor/ui/components/reading-tools";
import { type ConflictChoice, splitConflicts } from "@/shared/diff/conflicts";

function MarkdownSegment({ body }: { body: string }) {
  const { document } = useMemo(() => readNote(body), [body]);
  return (
    <Markdown components={elements} highlighter={highlight}>
      {document}
    </Markdown>
  );
}

export function NoteMarkdown({
  body,
  onToggle,
  onOpenLink,
  waitingLink = null,
  linkTo,
  missing,
  renderComponent,
  activeConflict,
  rawConflicts,
  onToggleRawConflict,
  onResolveConflict,
  reading,
}: {
  body: string;
  /** Ticks or unticks the `n`th task; absent, the boxes are read-only. */
  onToggle?: ((n: number) => void) | undefined;
  /** Follows a link to another note; absent, links are only shown. */
  onOpenLink?: (target: string, link: string) => void;
  /** The link being followed, by the id it gave `onOpenLink`. */
  waitingLink?: string | null;
  /** Where a link to another note leads instead, as an address; null for nowhere (lib's LinkTargets). */
  linkTo?: (target: string) => string | null;
  /** What to say of a link that no note is known for (lib's MissingLinks); absent, none is drawn missing. */
  missing?: ((target: string) => string | null) | undefined;
  /** Shows a registered component live; absent (or returning null), it stays a code block. */
  renderComponent?: ((block: RenderedBlock) => ReactNode) | undefined;
  /** 0-based conflict index currently highlighted by the banner's jump controls. */
  activeConflict?: number | undefined;
  rawConflicts?: ReadonlySet<number> | undefined;
  onToggleRawConflict?: ((index: number, open: boolean) => void) | undefined;
  /** Resolves conflict `index` with `choice`; absent, conflict blocks render read-only. */
  onResolveConflict?: ((index: number, choice: ConflictChoice) => void) | undefined;
  /** Links on its headings and copy buttons on its code; absent, it has neither. */
  reading?: ReadingTools | undefined;
}) {
  const segments = useMemo(() => splitConflicts(body), [body]);
  const conflictCount = segments.filter((s) => s.type === "conflict").length;
  const plain = useMemo(() => (conflictCount === 0 ? readNote(body) : null), [body, conflictCount]);
  const actions = useMemo(
    () => (plain?.editable && onToggle ? { toggle: onToggle } : null),
    [plain?.editable, onToggle],
  );
  return (
    <TaskActions.Provider value={actions}>
      <LinkActions.Provider value={onOpenLink ?? null}>
        <LinkTargets.Provider value={linkTo ?? null}>
          <WaitingLink.Provider value={waitingLink}>
            <MissingLinks.Provider value={missing ?? null}>
              <ComponentRenderer.Provider value={renderComponent ?? null}>
                <Reading.Provider value={reading ?? null}>
                  {plain ? (
                    <Markdown components={elements} highlighter={highlight}>
                      {plain.document}
                    </Markdown>
                  ) : (
                    segments.map((seg, i) => (
                      <Fragment
                        key={seg.type === "conflict" ? `c-${seg.conflict.index}` : `t-${i}`}
                      >
                        {seg.type === "conflict" ? (
                          <ConflictBlock
                            conflict={seg.conflict}
                            total={conflictCount}
                            mode="read"
                            active={conflictCount > 1 && activeConflict === seg.conflict.index}
                            raw={rawConflicts?.has(seg.conflict.index)}
                            onRawChange={
                              onToggleRawConflict
                                ? (open) => onToggleRawConflict(seg.conflict.index, open)
                                : undefined
                            }
                            onResolve={onResolveConflict}
                          />
                        ) : seg.text.trim() ? (
                          <MarkdownSegment body={seg.text} />
                        ) : null}
                      </Fragment>
                    ))
                  )}
                </Reading.Provider>
              </ComponentRenderer.Provider>
            </MissingLinks.Provider>
          </WaitingLink.Provider>
        </LinkTargets.Provider>
      </LinkActions.Provider>
    </TaskActions.Provider>
  );
}
