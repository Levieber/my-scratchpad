import { operatorValue, setOperator } from "@/modules/search/domain/query";
import { useSearch } from "@/modules/search/ui/hooks/search.hook";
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

/**
 * The author filter: a segmented track (one author; one tab stop and arrow keys inside). Each edits the search box, so the query stays the one source.
 */
export function Filters() {
  const { q, filter } = useSearch();
  return FILTERS.map(({ operator, name, values }) => (
    <Segmented
      key={operator}
      aria-label={name}
      value={operatorValue(q, operator)}
      onValueChange={(value) => filter(setOperator(q, operator, value))}
    >
      {values.map(([value, label]) => (
        <SegmentedItem key={value} value={value}>
          {label}
        </SegmentedItem>
      ))}
    </Segmented>
  ));
}
