import { FilterMultiSelect } from "@/web/components/shell/multi-select";
import { useTags } from "@/web/hooks/notes.hook";
import { useTagFilter } from "@/web/hooks/tag-filter.hook";
import { t } from "@/web/lib/lang";
import { matchTags } from "@/web/lib/listing";

/**
 * Every tag, most used first, found by typing: a long tail of tags is a list to search, not a wall
 * of chips. Stays open while tags are picked, so several combine.
 */
export function TagPicker() {
  const tags = useTags();
  const { selected, onValueChange } = useTagFilter();
  const options = tags.map((x) => ({
    value: x.tag,
    label: `#${x.tag}`,
    keywords: x.tag,
    meta: x.count,
  }));
  return (
    <FilterMultiSelect
      label={t.notes.allTagsCount(tags.length)}
      popupLabel={t.notes.pickTags}
      listLabel={t.notes.allTags}
      options={options}
      value={selected}
      onValueChange={onValueChange}
      search={{ label: t.notes.findTag, empty: t.notes.noTag }}
      filter={(_opts, query) =>
        matchTags(tags, query).map((x) => ({
          value: x.tag,
          label: `#${x.tag}`,
          keywords: x.tag,
          meta: x.count,
        }))
      }
    />
  );
}
