import { toast } from "sonner";

import { opensInBrowser } from "@/modules/files/domain/files";
import type { ReadFile, ShownFile } from "@/modules/files/ui/helpers/note-files";
import { isRefusal } from "@/shared/ui/helpers/api-error";
import { t } from "@/shared/ui/helpers/lang";

/** Shows (or, with `save`, saves) a file read with a link's secret, as its address does in the app. */
export async function openFile(file: ShownFile, read: ReadFile, save = false) {
  const { id, name, type } = file;
  // Opened before the bytes arrive: after them, a browser takes it for a pop-up and blocks it.
  const tab = opensInBrowser(type) && !save ? window.open("", "_blank") : null;
  try {
    const url = URL.createObjectURL(await read(id));
    if (tab) return tab.location.replace(url);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    // The browser has it by then.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    // Refused, its link or the file is gone: asking again changes nothing.
    if (isRefusal(e)) toast.error(t.files.notShared(name), { id });
    else
      toast.error(t.files.notOpened(name), {
        id,
        // Time to reach the button.
        duration: 10_000,
        action: { label: t.files.tryAgain, onClick: () => void openFile(file, read, save) },
      });
  }
}
