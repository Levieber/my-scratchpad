import {
  BoldIcon,
  FileSymlinkIcon,
  HeadingIcon,
  LinkIcon,
  ListIcon,
  ClipboardListIcon,
  ListTodoIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react";
import { type KeyboardEvent, useRef } from "react";
import { flushSync } from "react-dom";

import type { NoteEditorProps } from "@/web/components/editor/note-editor";
import { WriteComponentErrors } from "@/web/components/editor/write-component-errors";
import { useFormPicker } from "@/web/components/editor/write-form-picker";
import { type PendingInsert, useWriteLinks } from "@/web/components/editor/write-links";
import { Hint } from "@/web/components/shell/hint";
import { IconButton } from "@/web/components/shell/icon-button";
import { Textarea } from "@/web/components/shell/text-input";
import { Toggle } from "@/web/components/shell/toggle";
import { bodyRef } from "@/web/hooks/focus";
import { useStore } from "@/web/hooks/store.hook";
import { editorFont } from "@/web/lib/editor-prefs";
import { t } from "@/web/lib/lang";
import {
  continueList,
  indent,
  link,
  setLines,
  tabIndents,
  type TextSel,
  unindent,
  wrap,
} from "@/web/lib/text-edit";
import { typeInto } from "@/web/lib/type-into";
import { cn } from "@/web/lib/utils";

type Edit = (sel: TextSel) => TextSel | null;

const TOOLS: { label: string; keys?: string; icon: LucideIcon; edit: Edit }[] = [
  { label: t.write.bold, keys: "Mod+B", icon: BoldIcon, edit: (s) => wrap(s, "**") },
  { label: t.write.heading, icon: HeadingIcon, edit: (s) => setLines(s, "heading") },
  { label: t.write.bulletedList, icon: ListIcon, edit: (s) => setLines(s, "bullet") },
  { label: t.groups.checklist, icon: ListTodoIcon, edit: (s) => setLines(s, "task") },
  { label: t.common.link, keys: "Mod+K", icon: LinkIcon, edit: link },
];

/** Null when there was no indent to take, so the note isn't marked as edited. */
function outdent(sel: TextSel): TextSel | null {
  const next = unindent(sel);
  return next.value === sel.value ? null : next;
}

// Ctrl/⌘ + a key, in the body only. K here is an external link; elsewhere it stays the search (shortcuts.hook.ts).
const KEYS: Record<string, Edit> = {
  b: (s) => wrap(s, "**"),
  i: (s) => wrap(s, "_"),
  k: link,
  "]": indent,
  "[": outdent,
};

/** The markdown itself, in a textarea, with helpers for those who don't know it. */
export function WriteView({ value, onChange, readOnly, noteId }: NoteEditorProps) {
  const font = useStore(editorFont);

  // Typing an edit in fires `input` with the cursor between places: nothing to suggest links from.
  const applying = useRef(false);

  /** Applies `edit` to the body and its selection; false when it had nothing to do. */
  const apply = (edit: Edit, saved?: PendingInsert | null) => {
    const el = bodyRef.current;
    if (!el || readOnly) return false;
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

  /** Indents or outdents; a `[[` dismissed with Escape stays dismissed where that moves it. */
  const move = (edit: Edit) => {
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
    const edit = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? KEYS[key] : undefined;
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
    <>
      <div
        className="flex flex-wrap items-center gap-0.5 px-4 pt-2 max-wide:px-2"
        role="toolbar"
        aria-label={t.write.formatting}
      >
        {TOOLS.map(({ label, keys, icon: Icon, edit }) => (
          <IconButton
            key={label}
            label={label}
            keys={keys}
            size="icon-sm"
            disabled={readOnly}
            onClick={() => apply(edit)}
          >
            <Icon />
          </IconButton>
        ))}
        <IconButton
          label={t.write.linkToNote}
          keys="Mod+Shift+K"
          size="icon-sm"
          disabled={readOnly}
          onClick={() => links.openPicker()}
        >
          <FileSymlinkIcon />
        </IconButton>
        <IconButton
          label={t.write.insertForm}
          size="icon-sm"
          disabled={readOnly}
          onClick={forms.open}
        >
          <ClipboardListIcon />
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
      <Textarea
        ref={bodyRef}
        className={cn(
          // On the note's sheet, which is its frame: no box of its own but the focus ring.
          "min-h-0 flex-1 resize-none border-transparent bg-transparent px-6 py-4 text-base/[1.6] tab-4 shadow-none field-sizing-fixed max-wide:px-3.5 max-wide:py-3 dark:bg-transparent",
          font === "mono" ? "font-mono" : "font-sans",
        )}
        aria-label={t.write.body}
        aria-description={readOnly ? undefined : t.write.tabHelp}
        placeholder={t.write.placeholder}
        value={value}
        readOnly={readOnly}
        onValueChange={onChange}
        onKeyDown={onKeyDown}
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
      {!readOnly && <WriteComponentErrors value={value} />}
      {links.overlays}
      {forms.dialog}
    </>
  );
}
