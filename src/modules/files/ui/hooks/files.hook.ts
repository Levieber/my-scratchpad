import { useMutation, useQuery } from "@tanstack/react-query";

import { api, explain, isApiError } from "@/app/ui/helpers/api";
import { done, handle, thenRead } from "@/app/ui/helpers/failures";
import { keys, queryClient, SAYS_WHY } from "@/app/ui/helpers/queries";
import { filePath } from "@/modules/files/domain/files";
import { forgetPath } from "@/modules/offline/ui/helpers/offline-cache";
import { t } from "@/shared/ui/helpers/lang";

/** Every file, what uses it and when an unused one goes: read again each time it is opened. */
export function useFiles() {
  const { data, error, isLoading } = useQuery({
    queryKey: keys.files,
    queryFn: api.files,
    refetchOnMount: "always",
    meta: SAYS_WHY,
  });
  return { data, loading: isLoading, error: error && !data ? explain(error) : null };
}

/** Deleting one for good. Never optimistic: a note may have come to use it meanwhile. */
export function useDeleteFile() {
  const { mutate, isPending, variables } = useMutation({
    mutationFn: async ({ id }: { id: string; name: string }) => {
      await api.deleteFile(id).catch((e: unknown) => {
        // Deleted elsewhere, or by a first try whose answer was lost.
        if (!isApiError(e, "fileNotFound")) throw e;
      });
      // The browser's own cache drops an address that was deleted; the service worker's doesn't.
      await forgetPath(filePath(id));
    },
    onSuccess: (_, { name }) => done(t.allFiles.deleted(name)),
    onError: handle,
    onSettled: thenRead(() => queryClient.invalidateQueries({ queryKey: keys.files })),
  });
  return { remove: mutate, deleting: isPending ? variables.id : undefined };
}
