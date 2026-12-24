import { useCallback, useMemo } from "react";

import type { Note, Space, Tag } from "@/app/ui/helpers/api";
import { noteLinkContext } from "@/modules/editor/ui/helpers/link-picker";
import { matchTags } from "@/modules/notes/ui/helpers/listing";
import { NO_SPACE } from "@/modules/views/ui/helpers/groups";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { FilterMultiSelect } from "@/shared/ui/components/controls/multi-select";
import { FilterSelect } from "@/shared/ui/components/controls/select";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

const VISIBLE_TAGS = 4;

const toTagOption = (x: Tag) => ({
  value: x.tag,
  label: `#${x.tag}`,
  keywords: x.tag,
  meta: x.count,
});

export function NoteLinkFilters({
  spaces,
  allTags,
  space,
  tags,
  countText,
  onSpaceChange,
  onTagsChange,
  onClear,
}: {
  spaces: readonly Space[];
  allTags: readonly Tag[];
  space: string | null;
  tags: readonly string[];
  countText: string;
  onSpaceChange: (next: string | null) => void;
  onTagsChange: (next: string[]) => void;
  onClear: () => void;
}) {
  const tagOptions = useMemo(() => allTags.map(toTagOption), [allTags]);
  const hasFilters = space !== null || tags.length > 0;

  return (
    <div className="flex flex-none flex-wrap items-center gap-1.5">
      {spaces.length > 0 && (
        <FilterSelect
          label={t.notes.spaceLabel}
          popupLabel={t.write.filterBySpace}
          listLabel={t.home.spaces}
          allOption={{ label: t.notes.allSpaces, triggerLabel: t.notes.anySpace }}
          pinnedOption={{ value: "none", label: NO_SPACE }}
          options={spaces.map((s) => ({ value: s.id, label: s.title }))}
          search={{ label: t.notes.findSpace, empty: t.notes.noSpaceCalled }}
          value={space ?? ""}
          onValueChange={(next) => onSpaceChange(next || null)}
        />
      )}
      {allTags.length > 0 && (
        <FilterMultiSelect
          label={t.common.tags}
          popupLabel={t.write.filterByTags}
          listLabel={t.write.filterTags}
          options={tagOptions}
          value={tags}
          onValueChange={onTagsChange}
          search={{ label: t.notes.findTag, empty: t.notes.noTag }}
          filter={(_opts, q) => matchTags(allTags, q).map(toTagOption)}
        >
          {tags.length > 0 ? (
            <>
              {t.common.tags}{" "}
              <span className="text-muted-foreground tabular-nums">({tags.length})</span>
            </>
          ) : (
            t.common.tags
          )}
        </FilterMultiSelect>
      )}
      {hasFilters && (
        <Button variant="ghost" size="sm" onClick={onClear}>
          {t.write.clearFilters}
        </Button>
      )}
      <span className="ml-auto text-xs text-muted-foreground tabular-nums">{countText}</span>
    </div>
  );
}

export function NoteLinkResults({
  notes,
  loading,
  active,
  parentTitles,
  spaceNames,
  onActiveChange,
  onPick,
}: {
  notes: readonly Note[];
  loading: boolean;
  active: number;
  parentTitles: ReadonlyMap<string, string>;
  spaceNames: ReadonlyMap<string, string>;
  onActiveChange: (index: number) => void;
  onPick: (note: Note) => void;
}) {
  const scrollIntoView = useCallback((el: HTMLButtonElement | null) => {
    el?.scrollIntoView?.({ block: "nearest" });
  }, []);

  if (notes.length === 0) {
    return (
      <div className="py-6 text-center">
        <ListMessage render={<output />} className="block">
          {loading ? t.write.searching : t.notes.noMatchingNotes}
        </ListMessage>
      </div>
    );
  }

  return (
    <ul
      aria-label={t.write.matchingNotes}
      data-slot="pad-note-link-list"
      className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain pr-1"
    >
      {notes.map((note, i) => {
        const highlighted = i === active;
        const ctx = noteLinkContext(note, parentTitles, spaceNames);
        const shownTags = ctx.tags.slice(0, VISIBLE_TAGS);
        const extraTags = ctx.tags.length - shownTags.length;
        return (
          <li key={note.id}>
            <button
              type="button"
              ref={highlighted ? scrollIntoView : undefined}
              data-slot="pad-note-link-option"
              data-highlighted={highlighted ? "" : undefined}
              onMouseEnter={() => onActiveChange(i)}
              onClick={() => onPick(note)}
              className={cn(
                "focus-ring-inset flex min-h-10 w-full cursor-default flex-col gap-1 rounded-md px-3 py-2 text-left transition-colors",
                highlighted
                  ? "bg-accent text-accent-foreground"
                  : "text-popover-foreground hover:bg-muted",
              )}
            >
              <span className="min-w-0 truncate text-sm font-medium">{note.title}</span>
              {(ctx.place || shownTags.length > 0) && (
                <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {ctx.place && <span className="min-w-0 truncate">{ctx.place}</span>}
                  {shownTags.map((tag) => (
                    <MetaBadge key={tag} variant="muted">
                      #{tag}
                    </MetaBadge>
                  ))}
                  {extraTags > 0 && <span className="tabular-nums">+{extraTags}</span>}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
