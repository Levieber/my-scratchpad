import { UploadIcon } from "lucide-react";
import { type ClipboardEvent, type DragEvent, useRef, useState } from "react";

import type { PendingInsert } from "@/modules/editor/ui/components/write-links";
import type { TextEdit } from "@/modules/editor/ui/components/write-tools";
import { insertBlock } from "@/modules/editor/ui/helpers/block-edit";
import { holdsFiles, withoutFile } from "@/modules/editor/ui/helpers/file-edit";
import { FILE_ENDINGS, fileMarkdown, filesIn, fileTypeOf } from "@/modules/files/domain/files";
import { UploadStrip } from "@/modules/files/ui/components/upload-strip";
import { sendFiles, uploads } from "@/modules/files/ui/helpers/browser-uploads";
import type { Upload } from "@/modules/files/ui/helpers/uploads";
import { useFileLimits } from "@/modules/files/ui/hooks/file-limits.hook";
import { newId } from "@/shared/domain/ids";
import { formatBytes } from "@/shared/ui/helpers/format-bytes";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

const ACCEPT = FILE_ENDINGS.map((ending) => `.${ending}`).join(",");

/** Over the whole editor, and the focus ring around its text. */
const DropHere = ({ limit }: { limit: number }) => (
  <div className="pointer-events-none absolute -inset-x-1 top-0 -bottom-1 z-10 grid place-content-center justify-items-center gap-1 rounded-lg border-2 border-dashed border-primary bg-accent p-4 text-center">
    <UploadIcon className="mb-2 size-6 text-primary" aria-hidden />
    <p className="font-semibold">{t.files.drop}</p>
    <p className="text-sm text-muted-foreground">{t.files.dropHint(formatBytes(limit))}</p>
  </div>
);

/**
 * Adding files in the Write view: pasted, dropped or picked, each goes in at the cursor at once
 * and is sent behind it. One that can't be kept is refused before anything is written.
 */
export function useWriteFiles({
  value,
  onChange,
  disabled,
  apply,
}: {
  value: string;
  onChange: (body: string) => void;
  /** The body can't take an edit now. */
  disabled: boolean;
  apply: (edit: TextEdit, saved?: PendingInsert | null) => boolean;
}) {
  const all = useStore(uploads.list);
  const [refused, setRefused] = useState<string | null>(null);
  /** Whether the cursor was ever put somewhere: until then it is at the top, where nobody meant. */
  const placed = useRef(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { off, maxBytes: limit } = useFileLimits();

  const refusal = (file: File) => {
    if (!fileTypeOf(file.name)) return t.files.wrongType(file.name);
    if (!file.size) return t.files.empty(file.name);
    return file.size > limit ? t.files.tooLarge(file.name, formatBytes(limit)) : null;
  };

  const add = (files: readonly File[]) => {
    if (disabled || !files.length) return;
    if (off) return setRefused(t.files.off);
    const fit = files.filter((file) => !refusal(file)).map((file) => ({ id: newId(), file }));
    setRefused(files.map(refusal).find((why) => why !== null) ?? null);
    if (!fit.length) return;
    const text = fit
      .map(({ id, file }) => fileMarkdown({ id, name: file.name, type: fileTypeOf(file.name)! }))
      .join("\n\n");
    const end = { start: value.length, end: value.length, openFrom: null };
    if (apply((s) => insertBlock(s, text), placed.current ? null : end)) void sendFiles(fit);
    placed.current = true;
  };

  // Kept once the strip goes: without room after the last line, the text there would slide down.
  const [roomAfter, setRoomAfter] = useState(false);
  const mentioned = new Set(filesIn(value));
  const here = all.filter(({ id }) => mentioned.has(id));
  if (!roomAfter && (here.length > 0 || refused)) setRoomAfter(true);
  const remove = ({ id }: Upload) => {
    void uploads.remove(id);
    onChange(withoutFile(value, id));
  };

  return {
    off,
    roomAfter,
    pick: () => input.current?.click(),
    onFocus: () => {
      placed.current = true;
    },
    onPaste: (e: ClipboardEvent) => {
      const files = [...e.clipboardData.files];
      // Text copied from a document brings a picture of itself along: the text is what is meant.
      if (!files.length || e.clipboardData.types.includes("text/plain")) return;
      e.preventDefault();
      add(files);
    },
    dropArea: {
      onDragOver: (e: DragEvent) => {
        if (!holdsFiles(e.dataTransfer)) return;
        // Else the browser leaves the app to open the file.
        e.preventDefault();
        setDragging(!disabled && !off);
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      },
      onDrop: (e: DragEvent) => {
        if (!holdsFiles(e.dataTransfer)) return;
        e.preventDefault();
        setDragging(false);
        add([...e.dataTransfer.files]);
      },
    },
    overlay: (
      <>
        {dragging && <DropHere limit={limit} />}
        <input
          ref={input}
          type="file"
          multiple
          hidden
          // Without HEIC among them, an iPhone hands its photos over as JPEG.
          accept={ACCEPT}
          aria-label={t.files.add}
          onChange={(e) => {
            add([...(e.currentTarget.files ?? [])]);
            // The same file can be picked again.
            e.currentTarget.value = "";
          }}
        />
      </>
    ),
    strip: (
      <UploadStrip
        uploads={here}
        refused={refused}
        onRetry={(id) => void uploads.retry(id)}
        onRemove={remove}
        onDismiss={() => setRefused(null)}
      />
    ),
  };
}
