import { ClipboardListIcon, FileSymlinkIcon, PaperclipIcon, TypeIcon } from "lucide-react";
import { type KeyboardEvent, useRef } from "react";
import { flushSync } from "react-dom";

import { bodyRef } from "@/app/ui/hooks/focus";
import type { NoteEditorProps } from "@/modules/editor/ui/components/note-editor";
import { WriteComponentErrors } from "@/modules/editor/ui/components/write-component-errors";
import { WriteConflicts } from "@/modules/editor/ui/components/write-conflicts";
import { useWriteFiles } from "@/modules/editor/ui/components/write-files";
import { useFormPicker } from "@/modules/editor/ui/components/write-form-picker";
import { type PendingInsert, useWriteLinks } from "@/modules/editor/ui/components/write-links";
import {
  outdent,
  type TextEdit,
  WRITE_KEYS,
  WRITE_TOOLS,
} from "@/modules/editor/ui/components/write-tools";
import { editorFont } from "@/modules/editor/ui/helpers/editor-prefs";
import { continueList, indent, tabIndents } from "@/modules/editor/ui/helpers/text-edit";
import { hasConflicts } from "@/shared/diff/conflicts";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Textarea } from "@/shared/ui/components/controls/text-input";
import { Toggle } from "@/shared/ui/components/controls/toggle";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";
import { typeInto } from "@/shared/ui/helpers/type-into";
import { cn } from "@/shared/ui/helpers/utils";
import { useStore } from "@/shared/ui/hooks/store.hook";

const ROOM_AFTER = "pb-[max(1rem,calc(40dvh-7rem))] max-wide:pb-[max(0.75rem,calc(40dvh-7rem))]";

/** The markdown itself, in a textarea, with helpers for those who don't know it. */
export function WriteView({
  value,
  onChange,
  readOnly,
  noteId,
  activeConflict,
  rawConflicts,
  onToggleRawConflict,
  onResolveConflict,
  onChangeConflictRaw,
}: NoteEditorProps) {
  const font = useStore(editorFont);
  const conflicted = hasConflicts(value);
  // Formatting helpers splice the whole body textarea; disable them while split into conflict segments.
  const toolsDisabled = readOnly || conflicted;

  // Typing an edit in fires `input` with the cursor between places: nothing to suggest links from.
  const applying = useRef(false);

  /** Applies `edit` to the body and its selection; false when it had nothing to do. */
  const apply = (edit: TextEdit, saved?: PendingInsert | null) => {
    const el = bodyRef.current;
    if (!el || toolsDisabled) return false;
    const start = saved ? saved.start : el.selectionStart;
    const end = saved ? saved.end : el.selectionEnd;
    const next = edit({ value: el.value, start, end });
    if (!next) return false;
    // Which end of the selection Shift+arrows move.
    const direction = el.selectionDirection;
    el.focus();
    // Typed in, so undo takes it back. The value is set too, as a browser may fire no `input` for
    // that, or not type it at all; rendered before the selection is, or the cursor would end up last.
    applying.current = true;
    typeInto(el, next.value);
    flushSync(() => onChange(next.value));
    applying.current = false;
    el.setSelectionRange(next.start, next.end, direction);
    return true;
  };

  const links = useWriteLinks({ value, readOnly, noteId, apply });

  const forms = useFormPicker({ value, readOnly, apply });
  const files = useWriteFiles({ value, onChange, noteId, disabled: toolsDisabled ?? false, apply });

  /** Indents or outdents; a `[[` dismissed with Escape stays dismissed where that moves it. */
  const move = (edit: TextEdit) => {
    const el = bodyRef.current;
    if (!el) return;
    const before = el.selectionStart;
    if (apply(edit)) links.shift(el.selectionStart - before);
  };

  // Escape lets the next Tab move focus on, so a list line isn't a keyboard trap.
  const tabLeaves = useRef(false);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (links.handleKeyDown(e)) return;
    const leaving = tabLeaves.current;
    // Shift is held on the way to Shift+Tab, so it doesn't call the leaving off.
    if (e.key !== "Shift") tabLeaves.current = e.key === "Escape" && !e.nativeEvent.isComposing;
    const key = e.key.toLowerCase();
    const edit = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? WRITE_KEYS[key] : undefined;
    if (edit) {
      // Taken even with nothing to do, or while an IME composes: on a Mac ⌘[ and ⌘] are the
      // browser's back and forward, and a Ctrl+K left alone opens the search.
      e.preventDefault();
      if (e.nativeEvent.isComposing) return;
      if (edit === indent || edit === outdent) move(edit);
      else apply(edit);
    } else if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const { value: text, selectionStart: start, selectionEnd: end } = e.currentTarget;
      if (leaving || e.nativeEvent.isComposing || readOnly) return;
      if (!tabIndents({ value: text, start, end })) return;
      e.preventDefault();
      move(e.shiftKey ? outdent : indent);
    } else if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      // While an IME composes, Enter picks a candidate.
      if (!e.nativeEvent.isComposing && apply(continueList)) e.preventDefault();
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col" {...files.dropArea}>
      <div
        // On a small phone the buttons narrow a little to stay on one line.
        className="flex items-center gap-0.5 px-4 pt-2 max-wide:px-2 max-wide:*:min-w-6 max-wide:*:shrink"
        role="toolbar"
        aria-label={t.write.formatting}
      >
        {WRITE_TOOLS.map(({ label, keys, icon: Icon, edit }) => (
          <IconButton
            key={label}
            label={label}
            keys={keys}
            size="icon-sm"
            disabled={toolsDisabled}
            onClick={() => apply(edit)}
          >
            <Icon />
          </IconButton>
        ))}
        <IconButton
          label={t.write.linkToNote}
          keys="Mod+Shift+K"
          size="icon-sm"
          disabled={toolsDisabled}
          onClick={() => links.openPicker()}
        >
          <FileSymlinkIcon />
        </IconButton>
        <IconButton
          label={t.write.insertForm}
          size="icon-sm"
          disabled={toolsDisabled}
          onClick={forms.open}
        >
          <ClipboardListIcon />
        </IconButton>
        <IconButton
          label={t.files.add}
          hint={files.off ? t.files.off : undefined}
          size="icon-sm"
          disabled={toolsDisabled || files.off}
          onClick={files.pick}
        >
          <PaperclipIcon />
        </IconButton>
        <Hint label={t.write.proportionalFont}>
          <Toggle
            size="sm"
            className="ml-auto"
            aria-label={t.write.proportionalFont}
            value={font === "sans"}
            onValueChange={(on) => editorFont.set(on ? "sans" : "mono")}
          >
            <TypeIcon />
          </Toggle>
        </Hint>
      </div>
      {conflicted ? (
        <WriteConflicts
          value={value}
          onChange={onChange}
          readOnly={readOnly}
          font={font}
          activeConflict={activeConflict}
          rawConflicts={rawConflicts}
          onToggleRawConflict={onToggleRawConflict}
          onResolveConflict={onResolveConflict}
          onChangeConflictRaw={onChangeConflictRaw}
        />
      ) : (
        <Textarea
          ref={bodyRef}
          className={cn(
            // On the note's sheet, which is its frame: no box of its own but the focus ring.
            // Above what is under it, which would cover its focus ring.
            "relative min-h-0 flex-1 resize-none border-transparent bg-transparent px-6 py-4 text-base/[1.6] tab-4 shadow-none field-sizing-fixed max-wide:px-3.5 max-wide:py-3 dark:bg-transparent",
            font === "mono" ? "font-mono" : "font-sans",
            // As much as the strip may take, and never more than the text is tall.
            files.roomAfter && ROOM_AFTER,
          )}
          aria-label={t.write.body}
          aria-description={readOnly ? undefined : t.write.tabHelp}
          placeholder={t.write.placeholder}
          value={value}
          readOnly={readOnly}
          onValueChange={onChange}
          onKeyDown={onKeyDown}
          onPaste={files.onPaste}
          onFocus={files.onFocus}
          onInput={(e) => {
            if (!applying.current) links.track(e.currentTarget);
          }}
          onSelect={(e) => links.track(e.currentTarget)}
          onBlur={() => {
            tabLeaves.current = false;
            links.onBlur();
          }}
          onScroll={(e) => links.onScroll(e.currentTarget.scrollTop)}
          aria-autocomplete="list"
          aria-controls={links.ariaControls}
          aria-activedescendant={links.ariaActiveDescendant}
        />
      )}
      {!readOnly && <WriteComponentErrors value={value} />}
      {links.overlays}
      {forms.dialog}
      {files.strip}
      {files.overlay}
    </div>
  );
}
