import { useQuery } from "@tanstack/react-query";

import { api } from "@/web/lib/api";
import { keys, POLL_MS } from "@/web/lib/queries";

/** Top-level `#space` areas from `GET /api/spaces`; undefined until the first response arrives. */
export const useSpacesData = () =>
  useQuery({ queryKey: keys.spaces, queryFn: api.spaces, refetchInterval: POLL_MS }).data;
