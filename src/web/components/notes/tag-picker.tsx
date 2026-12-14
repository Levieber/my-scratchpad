import { FilterMultiSelect } from "@/web/components/shell/multi-select";
import { useTags } from "@/web/hooks/notes.hook";
import { useTagFilter } from "@/web/hooks/tag-filter.hook";
import { matchTags } from "@/web/lib/listing";

/**
 * Every tag, most used first, found by typing: a long tail of tags is a list to search, not a wall
 * of chips. Stays open while tags are picked, so several combine.
 */
export function TagPicker() {
  const tags = useTags();
  const { selected, onValueChange } = useTagFilter();
  const options = tags.map((t) => ({
    value: t.tag,
    label: `#${t.tag}`,
    keywords: t.tag,
    meta: t.count,
  }));
  return (
    <FilterMultiSelect
      label={`All ${tags.length} tags`}
      popupLabel="Pick tags"
      listLabel="All tags"
      options={options}
      value={selected}
      onValueChange={onValueChange}
      search={{ label: "Find a tag", empty: "No tag holds" }}
      filter={(_opts, query) =>
        matchTags(tags, query).map((t) => ({
          value: t.tag,
          label: `#${t.tag}`,
          keywords: t.tag,
          meta: t.count,
        }))
      }
    />
  );
}
