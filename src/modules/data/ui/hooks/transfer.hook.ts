import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, isApiError } from "@/app/ui/helpers/api";
import { done, handle } from "@/app/ui/helpers/failures";
import { keys } from "@/app/ui/helpers/queries";
import { refetchNotes } from "@/app/ui/helpers/refetch-notes";
import {
  archiveText,
  Cut,
  type FileApi,
  importWithFiles,
  packArchive,
  type Unpacked,
} from "@/modules/data/domain/archive-files";
import { exportFilename } from "@/modules/data/ui/helpers/transfer";
import { isPassing } from "@/modules/files/domain/send";
import { failureOf } from "@/modules/files/ui/helpers/api-files";
import { ERROR_MESSAGES, isErrorCode } from "@/shared/domain/errors";
import { ruled } from "@/shared/domain/rules";
import { ApiError, Interrupted } from "@/shared/ui/helpers/api-error";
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

/** Undefined when the server has lost its bytes or can't reach them; offline, the export stops. */
const readFile = ({ id }: { id: string }) =>
  api.readFile(id).catch((e: unknown) => {
    if (e instanceof ApiError) return undefined;
    throw e;
  });

const fileApi: FileApi = {
  list: api.files,
  upload: (id, name, data) =>
    api.uploadFile(id, name, data).catch((e: unknown) => {
      if (!(e instanceof ApiError) || !isErrorCode(e.code)) throw e;
      // As the server says its own failures: in English, with the rule a language words it by.
      return e.rule
        ? { error: e.code, ...ruled(e.rule, ...e.params) }
        : { error: e.code, message: ERROR_MESSAGES[e.code] };
    }),
};

/** What cut an export or import, in words that say how far it got when that was the connection. */
const cutAs = (words: (done: number, total: number) => string) => (e: unknown) => {
  if (!(e instanceof Cut)) throw e;
  if (!isPassing(failureOf(e.cause))) throw e.cause;
  throw new Interrupted(words(e.done, e.total), { cause: e.cause });
};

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
      const leftOut: string[] = [];
      const parts = archive.files.length
        ? await Array.fromAsync(
            packArchive(archive, readFile, (file) => void leftOut.push(file.name)),
          ).catch(cutAs(t.settings.exportCut))
        : [archiveText(archive)];
      saveFile(exportFilename(archive), new Blob(parts));
      return leftOut;
    },
    onSuccess: (leftOut) => {
      if (leftOut.length)
        toast.warning(t.settings.exportedWithout(leftOut.length, leftOut.join(", ")));
      else done(t.settings.exported);
    },
    onError: handle,
  });
  return {
    exporting: isPending,
    exportNotes: (q: string, history: boolean, deleted = false) => mutate({ q, history, deleted }),
  };
}

/**
 * Sends what a file holds to the server. It resolves with the server's account of what it did, and
 * rejects with its refusal, for the form to word. What it changed is then asked for again: the
 * notes, their tags, views and pins.
 */
export function useImport() {
  const { mutateAsync, isPending } = useMutation({
    mutationFn: ({ archive, files }: { archive: unknown; files: Unpacked["files"] }) =>
      importWithFiles(archive, files, fileApi, api.importArchive).catch(
        cutAs(t.settings.importCut),
      ),
    onSuccess: () => refetchNotes(),
  });
  return { importing: isPending, importArchive: mutateAsync };
}
