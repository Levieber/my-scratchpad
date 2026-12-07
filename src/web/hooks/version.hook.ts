import { useQuery } from "@tanstack/react-query";

import { api } from "@/web/lib/api";
import { keys } from "@/web/lib/queries";

/**
 * The commit the server was built from: undefined while asked, null when it can't be known (offline,
 * or a server too old to say).
 */
export function useServerVersion(): string | null | undefined {
  const { data, isError } = useQuery({
    queryKey: keys.health,
    queryFn: async () => (await api.health()).version ?? null,
    // Asked again on focus once a minute old: a page left open still sees a deploy.
    staleTime: 60_000,
  });
  return isError ? null : data;
}
