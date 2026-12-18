import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { useCached } from "@/web/hooks/cached.hook";
import { api, type Space } from "@/web/lib/api";
import { keys, POLL_MS } from "@/web/lib/queries";

const EMPTY: Space[] = [];

/** Top-level `kind:space` areas from `GET /api/spaces`, with cached fallback before the first answer. */
export function useSpaces() {
  const { data, isFetching } = useQuery({
    queryKey: keys.spaces,
    queryFn: api.spaces,
    refetchInterval: POLL_MS,
  });
  const cached = useCached<Space[]>(data === undefined ? "/api/spaces" : null, EMPTY);
  const spaces = data ?? (cached.length > 0 ? cached : undefined);
  return {
    spaces,
    stale: data === undefined && spaces !== undefined && isFetching,
  };
}

/** Top-level `kind:space` areas from `GET /api/spaces`; undefined until the first response arrives. */
export const useSpacesData = () => useSpaces().spaces;

/** Each Space's name by its note's id, for the Space track and a board's lanes. */
export function useSpaceNames(): ReadonlyMap<string, string> {
  const spaces = useSpacesData();
  return useMemo(() => new Map((spaces ?? []).map((s) => [s.id, s.title])), [spaces]);
}
