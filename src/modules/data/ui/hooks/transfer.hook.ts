import { useMutation, useQuery } from "@tanstack/react-query";

import { api, isApiError } from "@/app/ui/helpers/api";
import { done, handle } from "@/app/ui/helpers/failures";
import { keys, refetchNotes } from "@/app/ui/helpers/queries";
import { exportFilename } from "@/modules/data/ui/helpers/transfer";
import { saveFile } from "@/shared/ui/helpers/download";
import { t } from "@/shared/ui/helpers/lang";

/**
 * What an import may send. Loaded once: it is the operator's setting. A server without import
 * answers `notFound`, read as null, and the app then offers neither export nor import (an older
 * server has no export either). While it loads, null too: nothing flashes in and out.
 */
export function useImportLimits() {
  return (
    useQuery({
      queryKey: keys.importLimits,
      queryFn: () =>
        api.importLimits().catch((e: unknown) => {
          if (isApiError(e, "notFound")) return null;
          throw e;
        }),
      staleTime: Infinity,
    }).data ?? null
  );
}

/** Saves the notes a search lists (all of them for none), as a file. Failures are worded by `handle`. */
export function useExport() {
  const { mutate, isPending } = useMutation({
    mutationFn: async ({
      q,
      history,
      deleted,
    }: {
      q: string;
      history: boolean;
      deleted: boolean;
    }) => {
      const archive = await api.exportArchive(q, history, deleted);
      saveFile(exportFilename(archive.exported_at), JSON.stringify(archive, null, 2) + "\n");
    },
    onSuccess: () => done(t.settings.exported),
    onError: handle,
  });
  return {
    exporting: isPending,
    exportNotes: (q: string, history: boolean, deleted = false) => mutate({ q, history, deleted }),
  };
}

/**
 * Sends a file's JSON to the server. It resolves with the server's account of what it did, and
 * rejects with its refusal, for the form to word. What it changed is then asked for again: the
 * notes, their tags, views and pins.
 */
export function useImport() {
  const { mutateAsync, isPending } = useMutation({
    mutationFn: (archive: unknown) => api.importArchive(archive),
    onSuccess: () => refetchNotes(),
  });
  return { importing: isPending, importArchive: mutateAsync };
}
