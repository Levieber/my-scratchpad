import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api } from "@/web/lib/api";
import {
  buildNoteLinkQuery,
  LINK_CHOICE_LIMIT,
  LINK_FETCH_LIMIT,
  rankLinkChoices,
} from "@/web/lib/link-picker";
import { keys } from "@/web/lib/queries";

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
    queryFn: enabled ? () => api.list({ q, space, limit: LINK_FETCH_LIMIT }) : skipToken,
    placeholderData: keepPreviousData,
  });
  const notes = useMemo(
    () => (data ? rankLinkChoices(data, query, self, LINK_CHOICE_LIMIT) : EMPTY),
    [data, query, self],
  );
  return { notes, loading: enabled && isPending, capped: (data?.length ?? 0) >= LINK_FETCH_LIMIT };
}
