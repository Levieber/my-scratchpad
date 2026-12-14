import { TagPicker } from "@/web/components/notes/tag-picker";
import { ChipToggle } from "@/web/components/shell/chip";
import { MultiChoice } from "@/web/components/shell/choice";
import { useTags } from "@/web/hooks/notes.hook";
import { useTagFilter } from "@/web/hooks/tag-filter.hook";
import { useWide } from "@/web/hooks/wide.hook";
import { t } from "@/web/lib/lang";
import { visibleFirst } from "@/web/lib/listing";

/**
 * The most used tags as chips, and the selected ones wherever they rank; every tag is one search
 * away in the picker. A phone shows two, so the toolbar keeps to a few lines and the list keeps the
 * screen.
 */
export function TagChips() {
  const tags = useTags();
  const { selected, onValueChange } = useTagFilter();
  const limit = useWide() ? 8 : 2;
  if (tags.length === 0) return null;
  const shown = visibleFirst(tags, limit, (x) => selected.includes(x.tag));
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <MultiChoice
        aria-label={t.common.tags}
        spacing={1.5}
        className="flex-wrap"
        value={selected}
        onValueChange={onValueChange}
      >
        {shown.map((x) => (
          <ChipToggle key={x.tag} value={x.tag}>
            #{x.tag}
            <span className="text-muted-foreground tabular-nums">{x.count}</span>
          </ChipToggle>
        ))}
      </MultiChoice>
      {tags.length > shown.length && <TagPicker />}
    </div>
  );
}
