// The body's editor, whatever its mode: the editor form and the outbox talk only to this, so a
// richer editor later is one more mode here rather than a change to them.
import { lazy, Suspense, useCallback, useMemo } from "react";

import { setInputValue } from "@/modules/blocks/domain/block-inputs";
import { componentsInBody, inputsIn } from "@/modules/blocks/domain/components";
import type { ConflictChoice } from "@/shared/diff/conflicts";
import { WriteView } from "@/web/components/editor/write-view";
import { renderLiveComponent } from "@/web/components/notes/note-components";
import { type NoteInputs, NoteInputsContext } from "@/web/components/notes/note-inputs";
import { Loading } from "@/web/components/shell/loading";
import { UnreadScope } from "@/web/components/shell/offline-notice";
import { openLink, useNoteLinks } from "@/web/hooks/pages.hook";
import { toggleTask } from "@/web/lib/checklist-edit";
import type { EditorMode } from "@/web/lib/editor-session";
import { t } from "@/web/lib/lang";

export type NoteEditorProps = {
  /** The body, markdown byte for byte: no mode may rewrite what it doesn't change. */
  value: string;
  onChange: (body: string) => void;
  /**
   * Changes when the body was replaced from outside (the server, a merge, a restore): a mode that
   * keeps its own copy of the body resets from `value` then. Read and Write render `value`, so
   * need not.
   */
  external: number;
  mode: EditorMode;
  readOnly?: boolean;
  /** The note as the server has it; absent for one it hasn't seen yet. */
  noteId?: string | undefined;
  /** 0-based conflict index highlighted by the conflict banner's jump controls. */
  activeConflict?: number | undefined;
  rawConflicts?: ReadonlySet<number> | undefined;
  onToggleRawConflict?: ((index: number, open: boolean) => void) | undefined;
  onResolveConflict?: ((index: number, choice: ConflictChoice) => void) | undefined;
  onChangeConflictRaw?: ((index: number, nextRaw: string) => void) | undefined;
};

// The renderer is only needed once a note is read: its own chunk wherever the bundler splits.
const NoteMarkdown = lazy(() =>
  import("@/web/components/editor/note-markdown").then((m) => ({ default: m.NoteMarkdown })),
);

const followLink = (target: string) => void openLink(target);

function ReadView({
  value,
  onChange,
  readOnly,
  noteId,
  activeConflict,
  rawConflicts,
  onToggleRawConflict,
  onResolveConflict,
}: NoteEditorProps) {
  const links = useNoteLinks(noteId);
  const toggle = useCallback(
    (n: number) => {
      const next = toggleTask(value, n);
      if (next !== null) onChange(next);
    },
    [value, onChange],
  );
  const noteInputs = useMemo<NoteInputs>(
    () => ({
      inputs: inputsIn(componentsInBody(value)),
      host: noteId,
      set: readOnly
        ? null
        : (name, next) => {
            const body = setInputValue(value, name, next);
            if (body !== null) onChange(body);
            return body !== null;
          },
    }),
    [value, onChange, readOnly, noteId],
  );
  const renderComponent = useMemo(
    () => renderLiveComponent(!readOnly, noteId ?? ""),
    [readOnly, noteId],
  );
  return (
    // Positioned so absolutely placed descendants (`sr-only` hints on links) scroll inside the
    // body rather than escaping `overflow-hidden` to stretch the viewport.
    <div className="relative min-h-0 flex-1 overflow-y-auto px-6 py-4 text-base/[1.6] wrap-break-word max-wide:px-3.5 max-wide:py-3">
      <UnreadScope inner>
        {value.trim() ? (
          <Suspense fallback={<Loading shape="lines" code />}>
            <NoteInputsContext.Provider value={noteInputs}>
              <NoteMarkdown
                body={value}
                onToggle={readOnly ? undefined : toggle}
                onOpenLink={links?.follow ?? followLink}
                isMissing={links?.isMissing}
                renderComponent={renderComponent}
                activeConflict={activeConflict}
                rawConflicts={rawConflicts}
                onToggleRawConflict={readOnly ? undefined : onToggleRawConflict}
                onResolveConflict={readOnly ? undefined : onResolveConflict}
              />
            </NoteInputsContext.Provider>
          </Suspense>
        ) : (
          <p className="text-muted-foreground">{t.editor.nothingYet}</p>
        )}
      </UnreadScope>
    </div>
  );
}

export function NoteEditor(props: NoteEditorProps) {
  return props.mode === "read" ? <ReadView {...props} /> : <WriteView {...props} />;
}
