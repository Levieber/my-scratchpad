import { toast } from "sonner";

import { replaceToNotes } from "@/app/ui/hooks/route.hook";
import { session } from "@/modules/editor/ui/helpers/session";
import { sendFiles } from "@/modules/files/ui/helpers/browser-uploads";
import { chooseFiles } from "@/modules/files/ui/helpers/choose-files";
import { heicAsJpeg } from "@/modules/files/ui/helpers/heic";
import { takeReceived } from "@/modules/files/ui/helpers/received";
import { readFileLimits } from "@/modules/files/ui/hooks/file-limits.hook";
import { t } from "@/shared/ui/helpers/lang";

/** Makes a note of each thing another app shared: its text, then its files. */
export async function receiveShared() {
  const query = new URLSearchParams(location.search);
  if (query.get("shared") === "lost") {
    replaceToNotes();
    toast.error(t.files.shareLost);
  }
  for (const { text, files } of await takeReceived()) {
    const { fit, refused, markdown } = chooseFiles(await heicAsJpeg(files), await readFileLimits());
    if (refused) toast.warning(refused);
    const body = [text, markdown].filter(Boolean).join("\n\n");
    if (!body) continue;
    // Without words of its own, the note is called what its first file is, not that file's address.
    const title = text ? "" : fit[0]!.file.name.replace(/\.[^.]+$/, "");
    replaceToNotes();
    void sendFiles(fit);
    await session.createSaved(body, "", title);
  }
}
