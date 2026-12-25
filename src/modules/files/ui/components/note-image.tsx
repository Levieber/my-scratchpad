import { ImageOffIcon } from "lucide-react";
import { useContext, useState } from "react";

import { filePath } from "@/modules/files/domain/files";
import { TryAgain, UploadStatus } from "@/modules/files/ui/components/upload-status";
import { NEW_TAB, NoteFilesContext, type ReadFile } from "@/modules/files/ui/helpers/note-files";
import { useLinkedImage } from "@/modules/files/ui/hooks/linked-image.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { t } from "@/shared/ui/helpers/lang";

const PICTURE = "max-h-[80dvh] max-w-full rounded-lg border border-border";

type Size = { width: number; height: number };

/** The room an image of this size takes, so it is there before the image is. */
const roomFor = ({ width, height }: Size) => ({
  width: `min(${width}px, ${(80 * width) / height}dvh)`,
  aspectRatio: `auto ${width} / ${height}`,
});

/** An image of the note's own; opened alone, it shows at its full size. */
export function NoteImage({ id, alt }: { id: string; alt: string }) {
  const files = useContext(NoteFilesContext);
  const upload = files?.upload(id);
  // Of the device's image, kept for the server's: the text under it stays where it is meanwhile.
  const [size, setSize] = useState<Size>();
  if (upload?.preview)
    return (
      <span className="relative block w-fit max-w-full">
        <img
          src={upload.preview}
          alt={alt}
          onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) =>
            setSize({ width, height })
          }
          style={size && roomFor(size)}
          className="max-h-[80dvh] min-h-20 max-w-full min-w-60 rounded-lg border border-border object-cover"
        />
        <span className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-md border border-border bg-popover px-3 py-2">
          <UploadStatus upload={upload} />
          <TryAgain upload={upload} onRetry={files!.tryAgain} />
        </span>
      </span>
    );
  if (files?.read) return <LinkedImage id={id} alt={alt} read={files.read} />;
  // Drawn anew once the server has it: a browser asks for a missing image only once.
  return <SentImage key={String(files?.find(id) !== undefined)} id={id} alt={alt} size={size} />;
}

const MissingImage = ({ alt }: { alt: string }) => (
  <span className="my-2 flex items-center gap-2 rounded-lg border border-border p-3 text-sm text-muted-foreground">
    <ImageOffIcon className="size-4 flex-none" aria-hidden />
    <span className="min-w-0">
      {alt && <b className="wrap-anywhere text-foreground">{alt}: </b>}
      {t.files.imageMissing}
    </span>
  </span>
);

/** A visitor's: its room is held while it is read. */
function LinkedImage({ id, alt, read }: { id: string; alt: string; read: ReadFile }) {
  const src = useLinkedImage(id, read);
  if (src === null) return <MissingImage alt={alt} />;
  if (!src) return <span className="block h-40 rounded-lg bg-muted" />;
  return <img src={src} alt={alt} className={PICTURE} />;
}

function SentImage({ id, alt, size }: { id: string; alt: string; size: Size | undefined }) {
  const online = useOnline();
  const [failed, setFailed] = useState(false);
  // One never seen here fails offline: worth asking for again once there is a connection.
  const [wasOnline, setWasOnline] = useState(online);
  if (online !== wasOnline) {
    setWasOnline(online);
    if (online) setFailed(false);
  }
  if (failed) return <MissingImage alt={alt} />;
  return (
    <a
      href={filePath(id)}
      {...NEW_TAB}
      aria-label={alt ? undefined : t.editor.image}
      className="block w-fit max-w-full rounded-lg focus-ring"
    >
      <img
        src={filePath(id)}
        alt={alt}
        loading="lazy"
        style={size && roomFor(size)}
        onError={() => setFailed(true)}
        className={PICTURE}
      />
    </a>
  );
}
