// Which of the files a person gives go in a note, and what the note says of them.
import { fileMarkdown, fileTypeOf } from "@/modules/files/domain/files";
import { isHeic } from "@/modules/files/ui/helpers/heic";
import { formatBytes } from "@/shared/domain/format-bytes";
import { newId } from "@/shared/domain/ids";
import { t } from "@/shared/ui/helpers/lang";

export type Limits = { off: boolean; maxBytes: number };

const refusal = ({ name, size }: File, { off, maxBytes }: Limits) => {
  if (off) return t.files.off;
  if (isHeic(name)) return t.files.heic(name);
  if (!fileTypeOf(name)) return t.files.wrongType(name);
  if (!size) return t.files.empty(name);
  return size > maxBytes ? t.files.tooLarge(name, formatBytes(maxBytes)) : null;
};

/** The ones that can be kept, under ids of their own, and why the first of the others can't. */
export function chooseFiles(files: readonly File[], limits: Limits) {
  const fit = files
    .filter((file) => refusal(file, limits) === null)
    .map((file) => ({ id: newId(), file }));
  return {
    fit,
    refused: files.map((file) => refusal(file, limits)).find((why) => why !== null) ?? null,
    markdown: fit
      .map(({ id, file }) => fileMarkdown({ id, name: file.name, type: fileTypeOf(file.name)! }))
      .join("\n\n"),
  };
}
