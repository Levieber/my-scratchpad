import { useCallback, useMemo } from "react";

import { Button } from "@/web/components/shell/button";
import { ListMessage } from "@/web/components/shell/list-message";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import { FilterMultiSelect } from "@/web/components/shell/multi-select";
import { FilterSelect } from "@/web/components/shell/select";
import type { Note, Space, Tag } from "@/web/lib/api";
import { NO_SPACE } from "@/web/lib/groups";
import { noteLinkContext } from "@/web/lib/link-picker";
import { matchTags } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

const VISIBLE_TAGS = 4;

const toTagOption = (t: Tag) => ({
  value: t.tag,
  label: `#${t.tag}`,
  keywords: t.tag,
  meta: t.count,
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
          label="Space:"
          popupLabel="Filter by Space"
          listLabel="Spaces"
          allOption={{ label: "All spaces" }}
          pinnedOption={{ value: "none", label: NO_SPACE }}
          options={spaces.map((s) => ({ value: s.id, label: s.title }))}
          search={{ label: "Find a Space", empty: "No Space is called" }}
          value={space ?? ""}
          onValueChange={(next) => onSpaceChange(next || null)}
        />
      )}
      {allTags.length > 0 && (
        <FilterMultiSelect
          label="Tags"
          popupLabel="Filter by tags"
          listLabel="Filter tags"
          options={tagOptions}
          value={tags}
          onValueChange={onTagsChange}
          search={{ label: "Find a tag", empty: "No tag holds" }}
          filter={(_opts, q) => matchTags(allTags, q).map(toTagOption)}
        >
          {tags.length > 0 ? (
            <>
              Tags <span className="text-muted-foreground tabular-nums">({tags.length})</span>
            </>
          ) : (
            "Tags"
          )}
        </FilterMultiSelect>
      )}
      {hasFilters && (
        <Button variant="ghost" size="sm" onClick={onClear}>
          Clear filters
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
          {loading ? "Searching…" : "No matching notes."}
        </ListMessage>
      </div>
    );
  }

  return (
    <ul
      aria-label="Matching notes"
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
