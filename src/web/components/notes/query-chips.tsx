import { removeToken } from "@/shared/query";
import { ChipRemove } from "@/web/components/shell/chip";
import { usePageTitle } from "@/web/hooks/pages.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { type OperatorChip, operatorChips } from "@/web/lib/query-chips";
import { cn } from "@/web/lib/utils";

/**
 * The operators typed in the search box that the filter and tag chips can't show (a page, a tag
 * prefix, either tag, an exclusion), each as a chip a press takes out of the query.
 */
export function QueryChips() {
  const { q } = useSearch();
  const chips = operatorChips(q);
  if (chips.length === 0) return null;
  return (
    <fieldset aria-label="Operators" className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <Chip key={chip.token} chip={chip} />
      ))}
    </fieldset>
  );
}

function Chip({ chip }: { chip: OperatorChip }) {
  const { q, filter } = useSearch();
  const title = usePageTitle(chip.page ?? "");
  const label = chip.page === undefined ? chip.label : `in ${title}`;
  return (
    <ChipRemove
      aria-label={`Remove: ${chip.excluded ? `without ${label}` : label}`}
      onClick={() => filter(removeToken(q, chip.token))}
    >
      <span className={cn(chip.excluded && "line-through")}>{label}</span>
    </ChipRemove>
  );
}
