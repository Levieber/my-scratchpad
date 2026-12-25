import { ClockIcon, RotateCwIcon } from "lucide-react";

import type { Upload } from "@/modules/files/ui/helpers/uploads";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { ToneIcon } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

/** How much of a file has arrived. */
function UploadBar({ name, share }: { name: string; share: number }) {
  const percent = Math.round(share * 100);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground tabular-nums">
      <progress
        aria-label={t.files.uploading(name)}
        max={100}
        value={percent}
        className="h-1.5 min-w-0 flex-1 appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
      />
      {percent}%
    </span>
  );
}

/** How an upload stands, in a line: how far it is, why it waits, or why it was refused. */
export function UploadStatus({ upload }: { upload: Upload }) {
  const online = useOnline();
  // Cut on the way, it is asked for again for a while: how far it got says less than why it stands.
  if (upload.state === "sending" && online)
    return <UploadBar name={upload.name} share={upload.share} />;
  const failed = upload.state === "failed";
  return (
    <span className="flex min-w-0 flex-1 items-start gap-1.5 text-xs text-muted-foreground">
      {/* As tall as a line, so the icon is level with the first when the words take two. */}
      <span className="flex h-lh flex-none items-center">
        {failed ? (
          <ToneIcon tone="error" compact />
        ) : (
          <ClockIcon className="size-3.5" aria-hidden />
        )}
      </span>
      <span className="min-w-0">
        {failed ? upload.reason : online ? t.files.waiting : t.files.whenOnline}
      </span>
    </span>
  );
}

export const TryAgain = ({ upload, onRetry }: { upload: Upload; onRetry: (id: string) => void }) =>
  upload.state === "failed" && (
    <Button variant="outline" size="sm" className="flex-none" onClick={() => onRetry(upload.id)}>
      <RotateCwIcon /> {t.files.tryAgain}
    </Button>
  );
