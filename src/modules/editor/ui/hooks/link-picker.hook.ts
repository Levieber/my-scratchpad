import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api } from "@/app/ui/helpers/api";
import { keys } from "@/app/ui/helpers/queries";
import {
  buildNoteLinkQuery,
  LINK_CHOICE_LIMIT,
  LINK_FETCH_LIMIT,
  rankLinkChoices,
} from "@/modules/editor/ui/helpers/link-picker";

const EMPTY: never[] = [];

/**
 * Filterable note search for the Insert Link picker dialog: searches by text, Space, and tags,
 * ranks title matches first, and excludes the open note itself.
 */
export function useNoteLinkSearch({
  query,
  space,
  tags,
  self,
  enabled,
}: {
  query: string;
  space: string | null;
  tags: readonly string[];
  self: string | undefined;
  enabled: boolean;
}) {
  const q = buildNoteLinkQuery(query, tags);
  const { data, isPending } = useQuery({
    queryKey: keys.noteLinkSearch(q, space),
    queryFn: () => api.list({ q, space, limit: LINK_FETCH_LIMIT }),
    enabled,
    placeholderData: keepPreviousData,
  });
  const notes = useMemo(
    () => (data ? rankLinkChoices(data, query, self, LINK_CHOICE_LIMIT) : EMPTY),
    [data, query, self],
  );
  return { notes, loading: enabled && isPending, capped: (data?.length ?? 0) >= LINK_FETCH_LIMIT };
}
