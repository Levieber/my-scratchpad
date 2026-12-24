import { matchTags } from "@/modules/notes/ui/helpers/listing";
import { useTags } from "@/modules/notes/ui/hooks/notes.hook";
import { useTagFilter } from "@/modules/properties/ui/hooks/tag-filter.hook";
import { FilterMultiSelect } from "@/shared/ui/components/controls/multi-select";
import { t } from "@/shared/ui/helpers/lang";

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
