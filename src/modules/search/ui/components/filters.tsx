import { operatorValue, setOperator } from "@/modules/search/domain/query";
import { currentSearch, filterSearch, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { t } from "@/shared/ui/helpers/lang";

// Each filter is an operator and its values: "author:" is anyone. (A reference is a tag:
// the tag filter below finds them.)
const FILTERS = [
  {
    operator: "author",
    name: t.notes.author,
    values: [
      ["", t.notes.anyone],
      ["human", t.notes.me],
      ["agent", t.shell.agents],
    ],
  },
] as const;

function FilterTrack({ operator, name, values }: (typeof FILTERS)[number]) {
  const value = useSearchValue((s) => operatorValue(s.q, operator));
  return (
    <Segmented
      aria-label={name}
      value={value}
      onValueChange={(next) => filterSearch(setOperator(currentSearch().q, operator, next))}
    >
      {values.map(([option, label]) => (
        <SegmentedItem key={option} value={option}>
          {label}
        </SegmentedItem>
      ))}
    </Segmented>
  );
}

/**
 * The author filter: a segmented track (one author; one tab stop and arrow keys inside). Each edits the search box, so the query stays the one source.
 */
export function Filters() {
  return FILTERS.map((filter) => <FilterTrack key={filter.operator} {...filter} />);
}
