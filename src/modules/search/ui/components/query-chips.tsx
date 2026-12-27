import { useMemo } from "react";

import { usePageTitle } from "@/modules/notes/ui/hooks/pages.hook";
import { removeToken } from "@/modules/search/domain/query";
import { type OperatorChip, operatorChips } from "@/modules/search/ui/helpers/query-chips";
import { currentSearch, filterSearch, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { ChipRemove } from "@/shared/ui/components/content/chip";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * The operators typed in the search box that the filter and tag chips can't show (a page, a tag
 * prefix, either tag, an exclusion), each as a chip a press takes out of the query.
 */
export function QueryChips() {
  const key = useSearchValue((s) =>
    operatorChips(s.q)
      .map((c) => c.token)
      .join("\n"),
  );
  const chips = useMemo(() => (key ? operatorChips(currentSearch().q) : []), [key]);
  if (chips.length === 0) return null;
  return (
    <fieldset aria-label={t.notes.operators} className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <Chip key={chip.token} chip={chip} />
      ))}
    </fieldset>
  );
}

function Chip({ chip }: { chip: OperatorChip }) {
  const title = usePageTitle(chip.page ?? "");
  const label = chip.page === undefined ? chip.label : t.query.in(title ?? "");
  return (
    <ChipRemove
      aria-label={t.notes.removeOperator(chip.excluded ? t.notes.without(label) : label)}
      onClick={() => filterSearch(removeToken(currentSearch().q, chip.token))}
    >
      <span className={cn(chip.excluded && "line-through")}>{label}</span>
    </ChipRemove>
  );
}
