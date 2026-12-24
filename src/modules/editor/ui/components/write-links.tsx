import { SearchIcon } from "lucide-react";
import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";

import type { Note } from "@/app/ui/helpers/api";
import { bodyRef } from "@/app/ui/hooks/focus";
import { NoteLinkDialog } from "@/modules/editor/ui/components/note-link-dialog";
import { insertNoteLink, linkQuery, pickLink } from "@/modules/editor/ui/helpers/link-edit";
import { noteLinkContext, stepCaretIndex } from "@/modules/editor/ui/helpers/link-picker";
import type { TextSel } from "@/modules/editor/ui/helpers/text-edit";
import { linkTo } from "@/modules/notes/domain/links";
import { parentsOf } from "@/modules/notes/ui/helpers/listing";
import { useLinkChoices, useParentTitles } from "@/modules/notes/ui/hooks/pages.hook";
import { useSpaceNames } from "@/modules/notes/ui/hooks/spaces.hook";
import {
  caretActiveId,
  CaretList,
  type CaretListOption,
} from "@/shared/ui/components/controls/caret-list";
import { t } from "@/shared/ui/helpers/lang";

type Edit = (sel: TextSel) => TextSel | null;
type LinkOption = CaretListOption & { note: Note };
export type PendingInsert = { start: number; end: number; openFrom: number | null };

const INLINE_TAG_LIMIT = 3;

function formatSecondary(place: string | null, tags: readonly string[]): string | undefined {
  const shown = tags.slice(0, INLINE_TAG_LIMIT).map((x) => `#${x}`);
  const extra = tags.length - shown.length;
  const tagText = shown.length > 0 ? `${shown.join(" ")}${extra > 0 ? ` +${extra}` : ""}` : "";
  if (place && tagText) return `${place} · ${tagText}`;
  return place ?? (tagText || undefined);
}

/**
 * Coordinates inline `[[` caret completion and the full Insert Link dialog for `WriteView`.
 */
export function useWriteLinks({
  value,
  readOnly,
  noteId,
  apply,
}: {
  value: string;
  readOnly: boolean | undefined;
  noteId: string | undefined;
  apply: (edit: Edit, saved?: PendingInsert | null) => boolean;
}) {
  const [writing, setWriting] = useState<{ from: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [picker, setPicker] = useState<{
    open: boolean;
    query: string;
    opener: HTMLElement | null;
  }>({
    open: false,
    query: "",
    opener: null,
  });
  const [scrolled, setScrolled] = useState(0);
  const pendingInsert = useRef<PendingInsert | null>(null);
  const listId = useId();

  const open = writing && writing.from !== dismissed && !picker.open ? writing : null;
  const { choices, loading } = useLinkChoices(open && open.query, noteId);
  const spaceNames = useSpaceNames();
  const parentIds = useMemo(() => parentsOf(choices), [choices]);
  const parentTitles = useParentTitles(parentIds);
  const options = useMemo<LinkOption[]>(
    () =>
      choices.map((note) => {
        const ctx = noteLinkContext(note, parentTitles, spaceNames);
        return {
          id: note.id,
          label: note.title,
          secondary: formatSecondary(ctx.place, ctx.tags),
          note,
        };
      }),
    [choices, parentTitles, spaceNames],
  );

  // Show once first results arrive so the empty state doesn't flash before the query responds.
  const picking = open !== null && (!loading || options.length > 0);
  const lit = Math.min(active, options.length);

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

  const openPicker = (prefill?: { query: string; openFrom: number | null }) => {
    if (readOnly) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const el = bodyRef.current;
    const currentSel = el
      ? { value: el.value, start: el.selectionStart, end: el.selectionEnd }
      : { value, start: value.length, end: value.length };
    const found = linkQuery(currentSel);
    pendingInsert.current = {
      start: currentSel.start,
      end: currentSel.end,
      openFrom: prefill ? prefill.openFrom : (found?.from ?? null),
    };
    setWriting(null);
    setPicker({ open: true, query: prefill ? prefill.query : (found?.query ?? ""), opener });
  };

  const pickInline = (option: LinkOption) => {
    apply((s) => {
      const now = linkQuery(s);
      return now ? pickLink(s, now.from, linkTo(option.note)) : null;
    });
    setWriting(null);
  };

  const pickFromDialog = (note: Note) => {
    const saved = pendingInsert.current;
    pendingInsert.current = null;
    setPicker({ open: false, query: "", opener: null });
    apply((s) => insertNoteLink(s, linkTo(note), saved?.openFrom), saved);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (picking && !e.nativeEvent.isComposing) {
      const pressed = e.key;
      if (
        pressed === "ArrowDown" ||
        pressed === "ArrowUp" ||
        pressed === "PageDown" ||
        pressed === "PageUp"
      ) {
        e.preventDefault();
        setActive((a) => stepCaretIndex(a, pressed, options.length, true));
        return true;
      }
      // Shift+Tab is left to the body, where it outdents or moves back.
      if (pressed === "Enter" || (pressed === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        if (lit === options.length) openPicker({ query: open.query, openFrom: open.from });
        else pickInline(options[lit]!);
        return true;
      }
      if (pressed === "Escape") {
        e.preventDefault();
        setDismissed(open.from);
        return true;
      }
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.shiftKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openPicker();
      return true;
    }
    return false;
  };

  const overlays = (
    <>
      {picking && (
        <CaretList
          id={listId}
          label={t.write.linkToANote}
          textarea={bodyRef}
          from={open.from}
          scrolled={scrolled}
          items={options}
          active={lit}
          emptyMessage={t.write.noMatchingNotes}
          onPick={pickInline}
          footer={{
            label: t.write.browseAll,
            icon: <SearchIcon />,
            onAction: () => openPicker({ query: open.query, openFrom: open.from }),
          }}
        />
      )}
      <NoteLinkDialog
        open={picker.open && !readOnly}
        initialQuery={picker.query}
        self={noteId}
        returnFocus={picker.opener}
        onOpenChange={(next) => setPicker((cur) => ({ ...cur, open: next }))}
        onPick={pickFromDialog}
      />
    </>
  );

  return {
    track,
    openPicker,
    handleKeyDown,
    /** The text before the cursor grew by `by`: a dismissed `[[` moved with it. */
    shift: (by: number) => setDismissed((at) => (at === null ? null : at + by)),
    onBlur: () => setWriting(null),
    onScroll: (top: number) => setScrolled(top),
    ariaControls: picking ? listId : undefined,
    ariaActiveDescendant: picking ? caretActiveId(listId, lit, options.length, true) : undefined,
    overlays,
  };
}
