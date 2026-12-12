import {
  BoldIcon,
  HeadingIcon,
  LinkIcon,
  ListIcon,
  ListTodoIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { flushSync } from "react-dom";

import { linkTo } from "@/shared/links";
import type { NoteEditorProps } from "@/web/components/editor/note-editor";
import { CaretList, caretOptionId } from "@/web/components/shell/caret-list";
import { Hint } from "@/web/components/shell/hint";
import { IconButton } from "@/web/components/shell/icon-button";
import { Textarea } from "@/web/components/shell/text-input";
import { Toggle } from "@/web/components/shell/toggle";
import { bodyRef } from "@/web/hooks/focus";
import { useLinkChoices } from "@/web/hooks/pages.hook";
import { useStore } from "@/web/hooks/store.hook";
import type { Note } from "@/web/lib/api";
import { editorFont } from "@/web/lib/editor-prefs";
import {
  continueList,
  link,
  linkQuery,
  pickLink,
  setLines,
  type TextSel,
  wrap,
} from "@/web/lib/text-edit";
import { cn } from "@/web/lib/utils";

type Edit = (sel: TextSel) => TextSel | null;

const TOOLS: { label: string; keys?: string; icon: LucideIcon; edit: Edit }[] = [
  { label: "Bold", keys: "Mod+B", icon: BoldIcon, edit: (s) => wrap(s, "**") },
  { label: "Heading", icon: HeadingIcon, edit: (s) => setLines(s, "heading") },
  { label: "Bulleted list", icon: ListIcon, edit: (s) => setLines(s, "bullet") },
  { label: "Checklist", icon: ListTodoIcon, edit: (s) => setLines(s, "task") },
  { label: "Link", keys: "Mod+K", icon: LinkIcon, edit: link },
];

// Ctrl/⌘ + a key, in the body only. K here is a link; elsewhere it stays the search (shortcuts.hook.ts).
const KEYS: Record<string, Edit> = {
  b: (s) => wrap(s, "**"),
  i: (s) => wrap(s, "_"),
  k: link,
};

/** The markdown itself, in a textarea, with helpers for those who don't know it. */
export function WriteView({ value, onChange, readOnly, noteId }: NoteEditorProps) {
  const font = useStore(editorFont);
  // Where the `[[` being written starts, and which choice is lit; `dismissed` is a `[[` Escape closed.
  const [writing, setWriting] = useState<{ from: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const open = writing && writing.from !== dismissed ? writing : null;
  const choices = useLinkChoices(open && open.query, noteId);
  const picking = open !== null && choices.length > 0;
  // The choices can shrink under the lit one.
  const lit = Math.min(active, choices.length - 1);
  const listId = useId();
  const [scrolled, setScrolled] = useState(0);

  const track = (el: HTMLTextAreaElement) => {
    const found = readOnly
      ? null
      : linkQuery({ value: el.value, start: el.selectionStart, end: el.selectionEnd });
    if (!found) {
      setWriting(null);
      setDismissed(null);
      return;
    }
    setWriting(found);
    setScrolled(el.scrollTop);
    setActive(0);
  };

  const pick = (note: Note) => {
    // Where the `[[` is now, not where it was last tracked: the caret may have moved since.
    apply((s) => {
      const now = linkQuery(s);
      return now ? pickLink(s, now.from, linkTo(note)) : null;
    });
    setWriting(null);
  };

  /** Applies `edit` to the body and its selection; false when it had nothing to do. */
  const apply = (edit: Edit) => {
    const el = bodyRef.current;
    if (!el || readOnly) return false;
    const next = edit({ value: el.value, start: el.selectionStart, end: el.selectionEnd });
    if (!next) return false;
    // Rendered before the selection is set, or the new text would put the cursor at its end.
    flushSync(() => onChange(next.value));
    el.focus();
    el.setSelectionRange(next.start, next.end);
    return true;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (picking && !e.nativeEvent.isComposing) {
      const pressed = e.key;
      if (pressed === "ArrowDown" || pressed === "ArrowUp") {
        e.preventDefault();
        const step = pressed === "ArrowDown" ? 1 : choices.length - 1;
        setActive((a) => (a + step) % choices.length);
        return;
      }
      if (pressed === "Enter" || pressed === "Tab") {
        e.preventDefault();
        pick(choices[lit]!);
        return;
      }
      if (pressed === "Escape") {
        e.preventDefault();
        setDismissed(open.from);
        return;
      }
    }
    const key = e.key.toLowerCase();
    const edit = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? KEYS[key] : undefined;
    if (edit) {
      e.preventDefault();
      apply(edit);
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
        aria-label="Formatting"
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
        <Hint label="Proportional font">
          <Toggle
            size="sm"
            className="ml-auto"
            aria-label="Proportional font"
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
        aria-label="Body"
        placeholder="Write anything. Markdown welcome."
        value={value}
        readOnly={readOnly}
        onValueChange={onChange}
        onKeyDown={onKeyDown}
        onInput={(e) => track(e.currentTarget)}
        onSelect={(e) => track(e.currentTarget)}
        onBlur={() => setWriting(null)}
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop)}
        aria-autocomplete="list"
        aria-controls={picking ? listId : undefined}
        aria-activedescendant={picking ? caretOptionId(listId, lit) : undefined}
      />
      {picking && (
        <CaretList
          id={listId}
          label="Link to a note"
          textarea={bodyRef}
          from={open.from}
          scrolled={scrolled}
          items={choices}
          itemLabel={(n) => n.title}
          active={lit}
          onPick={pick}
        />
      )}
    </>
  );
}
