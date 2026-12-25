import { FileTextIcon, XIcon } from "lucide-react";

import { TryAgain, UploadStatus } from "@/modules/files/ui/components/upload-status";
import type { Upload } from "@/modules/files/ui/helpers/uploads";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

/**
 * Under the text being written: the note's files on their way, and why one wasn't added. It takes
 * room only while there is something to say.
 */
export function UploadStrip({
  uploads,
  refused,
  onRetry,
  onRemove,
  onDismiss,
}: {
  uploads: readonly Upload[];
  refused: string | null;
  onRetry: (id: string) => void;
  onRemove: (upload: Upload) => void;
  onDismiss: () => void;
}) {
  if (!uploads.length && !refused) return null;
  return (
    <div className="max-h-[40%] flex-none overflow-y-auto rounded-b-lg border-t border-border bg-background/60 px-4 py-1.5 max-wide:px-3">
      {refused && (
        <div className="flex items-center gap-3 py-1">
          <Notice tone="warning" className="flex-1">
            {refused}
          </Notice>
          <IconButton label={t.common.dismiss} size="icon-sm" onClick={onDismiss}>
            <XIcon />
          </IconButton>
        </div>
      )}
      {uploads.length > 0 && (
        <ul aria-label={t.files.uploads}>
          {uploads.map((upload) => (
            <li key={upload.id} className="flex flex-wrap items-center gap-x-3 py-1.5">
              {upload.preview ? (
                <img
                  src={upload.preview}
                  alt=""
                  className="size-9 flex-none rounded-md object-cover"
                />
              ) : (
                <span className="grid size-9 flex-none place-items-center rounded-md bg-muted text-muted-foreground">
                  <FileTextIcon className="size-4" aria-hidden />
                </span>
              )}
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold">{upload.name}</span>
                <UploadStatus upload={upload} />
              </div>
              {/* On a phone it has a line of its own: beside the reason, it would leave it no room. */}
              <div className="max-wide:order-last max-wide:w-full max-wide:pl-12 max-wide:*:mt-1.5">
                <TryAgain upload={upload} onRetry={onRetry} />
              </div>
              <IconButton
                label={t.files.remove(upload.name)}
                size="icon-sm"
                onClick={() => onRemove(upload)}
              >
                <XIcon />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
