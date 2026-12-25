import { useEffect, useState } from "react";

import type { ReadFile } from "@/modules/files/ui/helpers/note-files";

/** Where the page shows an image read with a link's secret: null once it can't be read. */
export function useLinkedImage(id: string, read: ReadFile) {
  const [src, setSrc] = useState<string | null>();
  useEffect(() => {
    let gone = false;
    let url: string | undefined;
    read(id).then(
      (data) => {
        if (!gone) setSrc((url = URL.createObjectURL(data)));
      },
      () => {
        if (!gone) setSrc(null);
      },
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, read]);
  return src;
}
