import { operatorValue, setOperator } from "@/shared/query";
import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { useSearch } from "@/web/hooks/search.hook";

// Each filter is an operator and its values: "author:" is anyone. (A reference is a tag, #25:
// the tag filter below finds them.)
const FILTERS = [
  {
    operator: "author",
    name: "Author",
    values: [
      ["", "Anyone"],
      ["human", "Me"],
      ["agent", "Agents"],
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
