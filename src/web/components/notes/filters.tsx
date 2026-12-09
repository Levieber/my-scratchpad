import { operatorValue, setOperator } from "@/shared/query";
import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { useSearch } from "@/web/hooks/search.hook";

// Each filter is an operator and its values: "kind:" is any kind. A short label keeps the two
// tracks on one line of a 390 px phone; its name says it whole.
const FILTERS = [
  {
    operator: "kind",
    name: "Kind",
    values: [
      ["", "All"],
      ["note", "Notes"],
      ["reference", "Ref", "Reference"],
    ],
  },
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
 * The kind and author filters: a segmented track each (one kind, one author; one tab stop each
 * and arrow keys inside). Each edits the search box, so the query stays the one source.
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
      {values.map(([value, label, full]) => (
        <SegmentedItem key={value} value={value} aria-label={full}>
          {label}
        </SegmentedItem>
      ))}
    </Segmented>
  ));
}
