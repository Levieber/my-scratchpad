import { UploadIcon } from "lucide-react";
import { type ClipboardEvent, type DragEvent, useEffect, useRef, useState } from "react";

import type { PendingInsert } from "@/modules/editor/ui/components/write-links";
import type { TextEdit } from "@/modules/editor/ui/components/write-tools";
import { insertBlock } from "@/modules/editor/ui/helpers/block-edit";
import { holdsFiles, withoutFile } from "@/modules/editor/ui/helpers/file-edit";
import { FILE_ENDINGS, filesIn } from "@/modules/files/domain/files";
import { UploadStrip } from "@/modules/files/ui/components/upload-strip";
import { sendFiles, uploads } from "@/modules/files/ui/helpers/browser-uploads";
import { chooseFiles } from "@/modules/files/ui/helpers/choose-files";
import { heicAsJpeg, isHeic, pickedAsHeic } from "@/modules/files/ui/helpers/heic";
import type { Upload } from "@/modules/files/ui/helpers/uploads";
import { useFileLimits } from "@/modules/files/ui/hooks/file-limits.hook";
import { formatBytes } from "@/shared/domain/format-bytes";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

const accepted = () => [...FILE_ENDINGS, ...pickedAsHeic()].map((ending) => `.${ending}`).join(",");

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
  noteId,
  disabled,
  apply,
}: {
  value: string;
  onChange: (body: string) => void;
  noteId: string | undefined;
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
  const limits = useFileLimits();
  const { off, maxBytes: limit } = limits;

  const insert = (files: readonly File[]) => {
    if (disabled || !files.length) return;
    const chosen = chooseFiles(files, limits);
    setRefused(chosen.refused);
    if (!chosen.fit.length) return;
    const end = { start: value.length, end: value.length, openFrom: null };
    if (apply((s) => insertBlock(s, chosen.markdown), placed.current ? null : end))
      void sendFiles(chosen.fit);
    placed.current = true;
  };
  // While a photo is made a JPEG, the text may be written on, or give way to another note's.
  const latest = useRef({ insert, noteId });
  useEffect(() => {
    latest.current = { insert, noteId };
  });
  const add = (files: readonly File[]) => {
    if (files.some(({ name }) => isHeic(name)))
      void heicAsJpeg(files).then((ready) => {
        const now = latest.current;
        // A new note has no id until it is saved.
        if (!noteId || now.noteId === noteId) now.insert(ready);
      });
    else insert(files);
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
          accept={accepted()}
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
