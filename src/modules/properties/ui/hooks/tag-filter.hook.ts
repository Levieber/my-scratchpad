import { useMemo } from "react";

import { toggled } from "@/modules/notes/ui/helpers/listing";
import { parseQuery, toggleToken } from "@/modules/search/domain/query";
import { currentSearch, filterSearch, useSearchValue } from "@/modules/search/ui/hooks/search.hook";

/**
 * The tags the search narrows to, and how a toggle group changes them: each press adds or removes
 * `#tag` in the search, so several tags combine and the query stays the one source.
 */
export function useTagFilter() {
  const key = useSearchValue((s) => parseQuery(s.q).tags.join("\n"));
  const selected = useMemo(() => (key ? key.split("\n") : []), [key]);
  return {
    selected,
    onValueChange: (next: string[]) => {
      const tag = toggled(selected, next);
      if (tag) filterSearch(toggleToken(currentSearch().q, `#${tag}`));
    },
  };
}
