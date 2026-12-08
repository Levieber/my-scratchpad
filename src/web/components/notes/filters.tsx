import { operatorValue, setOperator } from "@/shared/query";
import { ChipRadio } from "@/web/components/shell/chip";
import { RadioToggleGroup } from "@/web/components/ui/toggle-group";
import { useSearch } from "@/web/hooks/search.hook";

// Each filter is an operator and its values: "kind:" is any kind.
const FILTERS = [
  {
    operator: "kind",
    name: "Kind",
    values: [
      ["", "All"],
      ["note", "Notes"],
      ["reference", "Reference"],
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
 * The kind and author filters: a radio group each (one kind, one author; one tab stop each and
 * arrow keys inside). Each edits the search box, so the query stays the one source.
 */
export function Filters() {
  const { q, filter } = useSearch();
  return (
    // The two read apart: a gap before the authors.
    <fieldset
      aria-label="Filters"
      className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1"
    >
      {FILTERS.map(({ operator, name, values }) => (
        <RadioToggleGroup
          key={operator}
          aria-label={name}
          spacing={1}
          className="flex-wrap"
          value={operatorValue(q, operator)}
          onValueChange={(value) => {
            if (typeof value === "string") filter(setOperator(q, operator, value));
          }}
        >
          {values.map(([value, label]) => (
            <ChipRadio key={value} value={value} size="md">
              {label}
            </ChipRadio>
          ))}
        </RadioToggleGroup>
      ))}
    </fieldset>
  );
}
