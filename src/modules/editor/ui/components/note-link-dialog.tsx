import { type KeyboardEvent, type RefObject, useEffect, useMemo, useRef, useState } from "react";

import type { Note } from "@/app/ui/helpers/api";
import { NoteLinkFilters, NoteLinkResults } from "@/modules/editor/ui/components/note-link-results";
import { type CaretNavKey, stepCaretIndex } from "@/modules/editor/ui/helpers/link-picker";
import { useNoteLinkSearch } from "@/modules/editor/ui/hooks/link-picker.hook";
import { parentsOf } from "@/modules/notes/ui/helpers/listing";
import { useTags } from "@/modules/notes/ui/hooks/notes.hook";
import { useParentTitles } from "@/modules/notes/ui/hooks/pages.hook";
import { useSpaceNames, useSpacesData } from "@/modules/notes/ui/hooks/spaces.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { Input } from "@/shared/ui/components/controls/text-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/overlays/dialog";
import { t } from "@/shared/ui/helpers/lang";

export type NoteLinkDialogProps = {
  open: boolean;
  initialQuery: string;
  self: string | undefined;
  /** Element to restore focus to when dismissed without picking (e.g. the toolbar button or textarea). */
  returnFocus?: HTMLElement | null | undefined;
  onOpenChange: (open: boolean) => void;
  onPick: (note: Note) => void;
  /** Other words for what is being picked (the link's by default). */
  heading?: string | undefined;
  description?: string | undefined;
  /** A choice above the results for the note being edited, which a search of others can't show. */
  thisNote?: { label: string; onPick: () => void } | undefined;
};

/**
 * Filterable Insert Link picker for WriteView: searches notes by title/text with Space and tag
 * filters, displays disambiguating Space/parent and quiet tags, and inserts `[[id|title]]`.
 */
export function NoteLinkDialog({
  open,
  initialQuery,
  self,
  returnFocus,
  onOpenChange,
  onPick,
  heading,
  description,
  thisNote,
}: NoteLinkDialogProps) {
  const pickedRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) pickedRef.current = false;
  }, [open]);

  const handlePick = (note: Note) => {
    pickedRef.current = true;
    onPick(note);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        initialFocus={searchRef}
        finalFocus={() => (pickedRef.current ? false : (returnFocus ?? true))}
        className="flex max-h-[min(85dvh,36rem)] max-w-[calc(100%-2rem)] flex-col gap-3 overflow-hidden p-4 sm:max-w-lg sm:p-5"
      >
        <DialogHeader className="flex-none gap-1 pr-8">
          <DialogTitle>{heading ?? t.write.linkToNote}</DialogTitle>
          <DialogDescription>{description ?? t.write.findNote}</DialogDescription>
        </DialogHeader>
        {open && thisNote && (
          <Button variant="outline" className="flex-none justify-start" onClick={thisNote.onPick}>
            {thisNote.label}
          </Button>
        )}
        {open && (
          <NoteLinkPickerBody
            searchRef={searchRef}
            initialQuery={initialQuery}
            self={self}
            onPick={handlePick}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NoteLinkPickerBody({
  searchRef,
  initialQuery,
  self,
  onPick,
}: {
  searchRef: RefObject<HTMLInputElement | null>;
  initialQuery: string;
  self: string | undefined;
  onPick: (note: Note) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [space, setSpace] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [active, setActive] = useState(0);

  const spaces = useSpacesData() ?? [];
  const spaceNames = useSpaceNames();
  const allTags = useTags();
  const { notes, loading, capped } = useNoteLinkSearch({
    query,
    space,
    tags,
    self,
    enabled: true,
  });
  const parentIds = useMemo(() => parentsOf(notes), [notes]);
  const parentTitles = useParentTitles(parentIds);
  const lit = notes.length > 0 ? Math.min(active, notes.length - 1) : 0;

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || notes.length === 0) return;
    if (
      e.key === "ArrowDown" ||
      e.key === "ArrowUp" ||
      e.key === "PageDown" ||
      e.key === "PageUp"
    ) {
      e.preventDefault();
      setActive((cur) => stepCaretIndex(cur, e.key as CaretNavKey, notes.length, false));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const target = notes[lit];
      if (target) onPick(target);
    }
  };

  const countText = loading
    ? t.write.searching
    : capped
      ? t.write.moreThan(notes.length)
      : t.home.noteCount(notes.length);

  return (
    <>
      <Input
        ref={searchRef}
        data-slot="pad-note-link-search"
        type="search"
        aria-label={t.write.searchNotes}
        placeholder={t.write.searchByText}
        value={query}
        onValueChange={(next) => {
          setQuery(next);
          setActive(0);
        }}
        onKeyDown={onSearchKeyDown}
      />
      <NoteLinkFilters
        spaces={spaces}
        allTags={allTags}
        space={space}
        tags={tags}
        countText={countText}
        onSpaceChange={(next) => {
          setSpace(next);
          setActive(0);
        }}
        onTagsChange={(next) => {
          setTags(next);
          setActive(0);
        }}
        onClear={() => {
          setSpace(null);
          setTags([]);
          setActive(0);
        }}
      />
      <NoteLinkResults
        notes={notes}
        loading={loading}
        active={lit}
        parentTitles={parentTitles}
        spaceNames={spaceNames}
        onActiveChange={setActive}
        onPick={onPick}
      />
    </>
  );
}
