import { useEffect, useState } from "react";

import type { ReadFile } from "@/modules/files/ui/helpers/note-files";
import { isRefusal } from "@/shared/ui/helpers/api-error";

/** Undefined while it is read; else where the page shows it, or why it can't. */
type Read = { src: string } | { refused: boolean };

/** An image read with a link's secret. */
export function useLinkedImage(id: string, read: ReadFile) {
  const [found, setFound] = useState<Read>();
  useEffect(() => {
    let gone = false;
    let url: string | undefined;
    read(id).then(
      (data) => {
        if (!gone) setFound({ src: (url = URL.createObjectURL(data)) });
      },
      (e: unknown) => {
        if (!gone) setFound({ refused: isRefusal(e) });
      },
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, read]);
  return found;
}
