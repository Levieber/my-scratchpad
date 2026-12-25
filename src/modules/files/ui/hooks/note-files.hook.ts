import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api } from "@/app/ui/helpers/api";
import { keys, SAYS_WHY } from "@/app/ui/helpers/queries";
import { filesIn } from "@/modules/files/domain/files";
import type { NoteFiles } from "@/modules/files/ui/components/note-file";
import { uploads } from "@/modules/files/ui/helpers/browser-uploads";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** How often a file the server doesn't have yet is asked for: another device may be sending it. */
const ARRIVES_MS = 30_000;

/** What the server knows of the files `body` mentions; asks nothing for a note without any. */
export function useNoteFiles(body: string): NoteFiles {
  const ids = useMemo(() => filesIn(body), [body]);
  const sending = useStore(uploads.list);
  const { data } = useQuery({
    queryKey: keys.files,
    queryFn: api.files,
    enabled: ids.length > 0,
    // Each card still names its file and opens it.
    meta: SAYS_WHY,
    refetchInterval: ({ state }) => {
      const has = new Set(state.data?.files.map(({ id }) => id));
      return ids.every((id) => has.has(id)) ? false : ARRIVES_MS;
    },
  });
  return useMemo(() => {
    const byId = new Map(data?.files.map((file) => [file.id, file]));
    return {
      find: (id) => byId.get(id),
      known: data !== undefined,
      upload: (id) => sending.find((upload) => upload.id === id),
      tryAgain: (id) => void uploads.retry(id),
    };
  }, [data, sending]);
}
