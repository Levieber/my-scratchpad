import { useQuery } from "@tanstack/react-query";

import { api } from "@/app/ui/helpers/api";
import { keys, SAYS_WHY } from "@/app/ui/helpers/queries";
import { DEFAULT_FILE_LIMITS } from "@/modules/files/domain/files";

/** Whether this server keeps files, and how large one may be. */
export function useFileLimits() {
  const { data } = useQuery({
    queryKey: keys.files,
    queryFn: api.files,
    staleTime: 60_000,
    meta: SAYS_WHY,
  });
  return {
    // Unknown (offline, say) is not a no: the server says so when a file reaches it.
    off: data?.enabled === false,
    maxBytes: data?.max_bytes ?? DEFAULT_FILE_LIMITS.maxBytes,
  };
}
