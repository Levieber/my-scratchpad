import { useQuery } from "@tanstack/react-query";

import { api } from "@/app/ui/helpers/api";
import { keys, queryClient, SAYS_WHY } from "@/app/ui/helpers/queries";
import { DEFAULT_FILE_LIMITS } from "@/modules/files/domain/files";
import type { FileList } from "@/modules/files/domain/schemas";
import type { Limits } from "@/modules/files/ui/helpers/choose-files";

const read = {
  queryKey: keys.files,
  queryFn: api.files,
  staleTime: 60_000,
  meta: SAYS_WHY,
};

const limitsOf = (data: FileList | undefined): Limits => ({
  // Unknown (offline, say) is not a no: the server says so when a file reaches it.
  off: data?.enabled === false,
  maxBytes: data?.max_bytes ?? DEFAULT_FILE_LIMITS.maxBytes,
});

/** The same, asked for once. */
export const readFileLimits = async () =>
  limitsOf(await queryClient.query(read).catch(() => undefined));

/** Whether this server keeps files, and how large one may be. */
export function useFileLimits() {
  return limitsOf(useQuery(read).data);
}
