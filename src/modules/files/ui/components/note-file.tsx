// A file in the Read view: an image as itself, anything else as a card with what it is.
import {
  DownloadIcon,
  ExternalLinkIcon,
  FileArchiveIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  ImageOffIcon,
  type LucideIcon,
} from "lucide-react";
import { createContext, type ReactNode, useContext, useState } from "react";

import { filePath, isImageType, opensInBrowser } from "@/modules/files/domain/files";
import type { StoredFile } from "@/modules/files/domain/schemas";
import { TryAgain, UploadStatus } from "@/modules/files/ui/components/upload-status";
import type { FileProps } from "@/modules/files/ui/helpers/file-blocks";
import type { Upload } from "@/modules/files/ui/helpers/uploads";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { formatBytes } from "@/shared/ui/helpers/format-bytes";
import { t } from "@/shared/ui/helpers/lang";

export type NoteFiles = {
  find: (id: string) => StoredFile | undefined;
  /** Whether the server has said which files there are. */
  known: boolean;
  /** One this device is still sending. */
  upload: (id: string) => Upload | undefined;
  tryAgain: (id: string) => void;
};

/** The files a note shows; null where they are only named (a card's glimpse, a shared note). */
export const NoteFilesContext = createContext<NoteFiles | null>(null);

const endingOf = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();

const ICONS: Record<string, LucideIcon> = {
  zip: FileArchiveIcon,
  csv: FileSpreadsheetIcon,
  xlsx: FileSpreadsheetIcon,
};

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" };

function CardFrame({
  icon: Icon,
  title,
  detail,
  action,
}: {
  icon: LucideIcon;
  title: ReactNode;
  detail: ReactNode;
  action?: ReactNode;
}) {
  return (
    <ClickableCard className="my-2 max-w-md flex-row items-center gap-3 p-2.5">
      <span className="grid size-10 flex-none place-items-center rounded-md bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        {title}
        <span className="text-xs text-muted-foreground tabular-nums">{detail}</span>
      </span>
      {action}
    </ClickableCard>
  );
}

function FileCard({ file }: { file: StoredFile }) {
  const { name, bytes } = file;
  const href = filePath(file.id);
  const opens = opensInBrowser(file.type);
  const ending = endingOf(name);
  return (
    <CardFrame
      icon={ICONS[ending] ?? FileTextIcon}
      detail={
        <>
          <span className="whitespace-nowrap">
            {ending.toUpperCase()} · {formatBytes(bytes)}
          </span>
          {opens && (
            <span aria-hidden>
              {" · "}
              <span className="whitespace-nowrap text-primary">
                {t.files.preview}
                <ExternalLinkIcon className="ml-0.5 inline size-3 align-[-2px]" />
              </span>
            </span>
          )}
        </>
      }
      title={
        <CoverButton
          className="truncate"
          render={<a href={href} {...(opens ? NEW_TAB : { download: name })} />}
        >
          {name}
          <span className="sr-only"> ({opens ? t.files.newTab : t.files.downloads})</span>
        </CoverButton>
      }
      action={
        opens ? (
          <IconButton
            label={t.files.download(name)}
            hint={t.files.downloadHint}
            className="relative z-10"
            nativeButton={false}
            render={<a href={href} download={name} aria-label={t.files.download(name)} />}
          >
            <DownloadIcon />
          </IconButton>
        ) : (
          <DownloadIcon className="mx-2.5 size-4 flex-none text-muted-foreground" aria-hidden />
        )
      }
    />
  );
}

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
  // Drawn anew once the server has it: a browser asks for a missing image only once.
  return <SentImage key={String(files?.find(id) !== undefined)} id={id} alt={alt} size={size} />;
}

function SentImage({ id, alt, size }: { id: string; alt: string; size: Size | undefined }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span className="my-2 flex items-center gap-2 rounded-lg border border-border p-3 text-sm text-muted-foreground">
        <ImageOffIcon className="size-4 flex-none" aria-hidden />
        <span className="min-w-0">
          {alt && <b className="wrap-anywhere text-foreground">{alt}: </b>}
          {t.files.imageMissing}
        </span>
      </span>
    );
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
        className="max-h-[80dvh] max-w-full rounded-lg border border-border"
      />
    </a>
  );
}

/** A file on a line of its own; `named` is how it reads where files aren't shown. */
export function NoteFile({
  "data-id": id,
  "data-label": label,
  "data-kind": kind,
  named,
}: FileProps & { named: ReactNode }) {
  const files = useContext(NoteFilesContext);
  if (!files) return <p className="my-2">{named}</p>;
  const file = files.find(id);
  const upload = files.upload(id);
  if (upload && !upload.preview)
    return (
      <CardFrame
        icon={FileTextIcon}
        title={<span className="truncate font-semibold">{upload.name}</span>}
        detail={<UploadStatus upload={upload} />}
        action={<TryAgain upload={upload} onRetry={files.tryAgain} />}
      />
    );
  if (kind === "image" && (!file || isImageType(file.type)))
    return (
      <figure className="my-3">
        <NoteImage id={id} alt={label} />
        {label && (
          <figcaption aria-hidden className="mt-1.5 text-sm text-muted-foreground">
            {label}
          </figcaption>
        )}
      </figure>
    );
  if (file) return <FileCard file={file} />;
  if (!files.known) return <p className="my-2">{named}</p>;
  return (
    <CardFrame
      icon={FileTextIcon}
      title={<span className="truncate font-semibold">{label}</span>}
      detail={t.files.missing}
    />
  );
}
