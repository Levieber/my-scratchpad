import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api } from "@/web/lib/api";
import { keys, POLL_MS } from "@/web/lib/queries";

/** Top-level `kind:space` areas from `GET /api/spaces`; undefined until the first response arrives. */
export const useSpacesData = () =>
  useQuery({ queryKey: keys.spaces, queryFn: api.spaces, refetchInterval: POLL_MS }).data;

/** Each Space's name by its note's id, for the Space track and a board's lanes. */
export function useSpaceNames(): ReadonlyMap<string, string> {
  const spaces = useSpacesData();
  return useMemo(() => new Map((spaces ?? []).map((s) => [s.id, s.title])), [spaces]);
}
