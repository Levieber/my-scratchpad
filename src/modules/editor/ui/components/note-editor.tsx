// The body's editor, whatever its mode: the editor form and the outbox talk only to this, so a
// richer editor later is one more mode here rather than a change to them.
import { lazy, Suspense, useCallback, useMemo } from "react";

import { setInputValue } from "@/modules/blocks/domain/block-inputs";
import { componentsInBody, inputsIn } from "@/modules/blocks/domain/components";
import { renderLiveComponent } from "@/modules/blocks/ui/components/note-components";
import { type NoteInputs, NoteInputsContext } from "@/modules/blocks/ui/components/note-inputs";
import { WriteView } from "@/modules/editor/ui/components/write-view";
import { toggleTask } from "@/modules/editor/ui/helpers/checklist-edit";
import type { EditorMode } from "@/modules/editor/ui/helpers/editor-session";
import { WithNoteFiles } from "@/modules/files/ui/components/with-note-files";
import { following, followLink, useNoteLinks } from "@/modules/notes/ui/hooks/note-links.hook";
import type { ConflictChoice } from "@/shared/diff/conflicts";
import { Loading } from "@/shared/ui/components/messages/loading";
import { UnreadScope } from "@/shared/ui/components/messages/offline-notice";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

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
  import("@/modules/editor/ui/components/note-markdown").then((m) => ({ default: m.NoteMarkdown })),
);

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
  const waitingLink = useStore(following);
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
              <WithNoteFiles body={value}>
                <NoteMarkdown
                  body={value}
                  onToggle={readOnly ? undefined : toggle}
                  onOpenLink={links?.follow ?? followLink}
                  waitingLink={waitingLink}
                  isMissing={links?.isMissing}
                  renderComponent={renderComponent}
                  activeConflict={activeConflict}
                  rawConflicts={rawConflicts}
                  onToggleRawConflict={readOnly ? undefined : onToggleRawConflict}
                  onResolveConflict={readOnly ? undefined : onResolveConflict}
                />
              </WithNoteFiles>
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
