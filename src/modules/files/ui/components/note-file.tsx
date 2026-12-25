// A file on a line of its own in the Read view: an image as a figure, anything else as a card.
import {
  DownloadIcon,
  ExternalLinkIcon,
  FileArchiveIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  type LucideIcon,
} from "lucide-react";
import { type ReactNode, useContext } from "react";

import { filePath, isImageType, opensInBrowser } from "@/modules/files/domain/files";
import { NoteImage } from "@/modules/files/ui/components/note-image";
import { TryAgain, UploadStatus } from "@/modules/files/ui/components/upload-status";
import type { FileProps } from "@/modules/files/ui/helpers/file-blocks";
import {
  NEW_TAB,
  NoteFilesContext,
  type ReadFile,
  type ShownFile,
} from "@/modules/files/ui/helpers/note-files";
import { openFile } from "@/modules/files/ui/helpers/open-file";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { formatBytes } from "@/shared/ui/helpers/format-bytes";
import { t } from "@/shared/ui/helpers/lang";

const endingOf = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();

const ICONS: Record<string, LucideIcon> = {
  zip: FileArchiveIcon,
  csv: FileSpreadsheetIcon,
  xlsx: FileSpreadsheetIcon,
};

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

function FileCard({ file, read }: { file: ShownFile; read: ReadFile | undefined }) {
  const { name, bytes } = file;
  const href = filePath(file.id);
  const opens = opensInBrowser(file.type);
  const ending = endingOf(name);
  const leads = (save: boolean, label?: string) =>
    read ? (
      <button type="button" aria-label={label} onClick={() => void openFile(file, read, save)} />
    ) : (
      <a href={href} aria-label={label} {...(save ? { download: name } : NEW_TAB)} />
    );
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
        <CoverButton className="truncate" render={leads(!opens)}>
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
            nativeButton={read !== undefined}
            render={leads(true, t.files.download(name))}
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

/** A file on a line of its own; `named` is how it reads where files aren't shown. */
export function NoteFile({
  "data-id": id,
  "data-label": label,
  "data-kind": kind,
  named,
}: FileProps & { named: ReactNode }) {
  const files = useContext(NoteFilesContext);
  // A visitor is told only of the files the link shows.
  if (!files || (files.read && !files.find(id))) return <p className="my-2">{named}</p>;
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
        <NoteImage id={id} alt={label} captioned={label !== ""} />
        {label && (
          <figcaption aria-hidden className="mt-1.5 text-sm text-muted-foreground">
            {label}
          </figcaption>
        )}
      </figure>
    );
  if (file) return <FileCard file={file} read={files.read} />;
  if (!files.known) return <p className="my-2">{named}</p>;
  return (
    <CardFrame
      icon={FileTextIcon}
      title={<span className="truncate font-semibold">{label}</span>}
      detail={t.files.missing}
    />
  );
}
