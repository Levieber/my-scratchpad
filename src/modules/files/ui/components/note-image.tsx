import { ImageOffIcon, RotateCwIcon } from "lucide-react";
import { useContext, useState } from "react";

import { filePath } from "@/modules/files/domain/files";
import { TryAgain, UploadStatus } from "@/modules/files/ui/components/upload-status";
import { NEW_TAB, NoteFilesContext, type ReadFile } from "@/modules/files/ui/helpers/note-files";
import { useLinkedImage } from "@/modules/files/ui/hooks/linked-image.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { t } from "@/shared/ui/helpers/lang";

const PICTURE = "max-h-[80dvh] max-w-full rounded-lg border border-border";

type Size = { width: number; height: number };

/** The room an image of this size takes, so it is there before the image is. */
const roomFor = ({ width, height }: Size) => ({
  width: `min(${width}px, ${(80 * width) / height}dvh)`,
  aspectRatio: `auto ${width} / ${height}`,
});

type Said = {
  /** What the image shows, in words. */
  alt: string;
  /** Whether those words are written under it too. */
  captioned?: boolean;
};

/** An image of the note's own; opened alone, it shows at its full size. */
export function NoteImage({ id, ...said }: { id: string } & Said) {
  const { alt } = said;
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
  if (files?.read) return <LinkedImage id={id} {...said} read={files.read} />;
  // Drawn anew once the server has it: a browser asks for a missing image only once.
  return <SentImage key={String(files?.find(id) !== undefined)} id={id} {...said} size={size} />;
}

const MissingImage = ({
  alt,
  captioned,
  onRetry,
}: Said & { onRetry?: (() => void) | undefined }) => (
  <span className="my-2 flex items-center gap-2 rounded-lg border border-border p-3 text-sm text-muted-foreground">
    <ImageOffIcon className="size-4 flex-none" aria-hidden />
    <span className="min-w-0 flex-1">
      {alt && <b className={captioned ? "sr-only" : "wrap-anywhere text-foreground"}>{alt}: </b>}
      <span className={captioned ? "inline-block first-letter:uppercase" : undefined}>
        {t.files.imageMissing}
      </span>
    </span>
    {onRetry && (
      <Button variant="outline" size="sm" className="flex-none text-foreground" onClick={onRetry}>
        <RotateCwIcon /> {t.files.tryAgain}
      </Button>
    )}
  </span>
);

type Linked = { id: string; read: ReadFile } & Said;

/** A visitor's; each try is an image of its own. */
function LinkedImage(image: Linked) {
  const [tries, setTries] = useState(0);
  return <ReadImage key={tries} {...image} onRetry={() => setTries(tries + 1)} />;
}

/** Its room is held while it is read. */
function ReadImage({ id, read, onRetry, ...said }: Linked & { onRetry: () => void }) {
  const found = useLinkedImage(id, read);
  if (!found) return <span className="block h-40 rounded-lg bg-muted" />;
  // Refused, its link or the image is gone: asking again changes nothing.
  if ("refused" in found)
    return <MissingImage {...said} onRetry={found.refused ? undefined : onRetry} />;
  return <img src={found.src} alt={said.alt} className={PICTURE} />;
}

function SentImage({ id, size, ...said }: { id: string; size: Size | undefined } & Said) {
  const { alt } = said;
  const online = useOnline();
  const [failed, setFailed] = useState(false);
  // One never seen here fails offline: worth asking for again once there is a connection.
  const [wasOnline, setWasOnline] = useState(online);
  if (online !== wasOnline) {
    setWasOnline(online);
    if (online) setFailed(false);
  }
  if (failed) return <MissingImage {...said} />;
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
