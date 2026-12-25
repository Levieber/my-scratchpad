import { DownloadIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { opensInBrowser } from "@/modules/files/domain/files";
import type { FileUse, ListedFile, RemovedFile } from "@/modules/files/domain/schemas";
import { NEW_TAB } from "@/modules/files/ui/helpers/note-files";
import { ago, daysLeft } from "@/modules/notes/ui/helpers/listing";
import { QuietLink, QuietLinkButton } from "@/shared/ui/components/content/quiet";
import { Button } from "@/shared/ui/components/controls/button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { formatBytes } from "@/shared/ui/helpers/format-bytes";
import { locale, t } from "@/shared/ui/helpers/lang";

/** How many of the notes that use a file are named before they are only counted. */
const NAMED = 3;

function Use({ use }: { use: FileUse }) {
  const title = use.title || t.common.untitled;
  if (use.where === "trash") return <span>{t.allFiles.inTrash(title)}</span>;
  return (
    <>
      <QuietLinkButton className="-my-1 max-w-56 text-left" onClick={() => void openNote(use.id)}>
        {title}
      </QuietLinkButton>
      {use.where === "history" && <span>{t.allFiles.inVersion}</span>}
    </>
  );
}

function Uses({ uses }: { uses: readonly FileUse[] }) {
  return (
    <>
      <span>{t.allFiles.usedIn}</span>
      {uses.slice(0, NAMED).map((use, i) => (
        <Fragment key={use.id}>
          {i > 0 && <span aria-hidden>·</span>}
          <Use use={use} />
        </Fragment>
      ))}
      {uses.length > NAMED && <span>{t.allFiles.moreNotes(uses.length - NAMED)}</span>}
    </>
  );
}

type RowActions = {
  /** Which file is being deleted, if any. */
  deleting: string | undefined;
  disabled: boolean;
  onDelete: () => void;
};

function Row({
  file,
  title,
  fate,
  download,
  deletable = true,
  deleting,
  disabled,
  onDelete,
}: RowActions & {
  file: { id: string; name: string; bytes: number; created_at: string };
  title: ReactNode;
  /** What uses it, or what becomes of it. */
  fate: ReactNode;
  download?: ReactNode;
  deletable?: boolean;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-card p-3.5 max-wide:p-3">
      <span className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
        {title}
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatBytes(file.bytes)} · {t.allFiles.added(ago(file.created_at))}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
          {fate}
        </span>
      </span>
      <span className="flex flex-none items-center gap-1.5">
        {download}
        {deletable && (
          <Button
            variant="outline"
            size="sm"
            destructive
            aria-label={t.allFiles.deleteOf(file.name)}
            disabled={disabled || (deleting !== undefined && deleting !== file.id)}
            pending={deleting === file.id}
            onClick={onDelete}
          >
            {t.trash.forever}
          </Button>
        )}
      </span>
    </li>
  );
}

export function FileRow({ file, ...actions }: RowActions & { file: ListedFile }) {
  const opens = opensInBrowser(file.type);
  return (
    <Row
      {...actions}
      file={file}
      // The server refuses it too: a note would be left with a hole.
      deletable={!file.used_in.some((use) => use.where === "note")}
      title={
        <QuietLink
          href={file.url}
          className="self-start text-sm font-semibold text-foreground"
          {...(opens ? NEW_TAB : { download: file.name })}
        >
          {file.name}
          <span className="sr-only"> ({opens ? t.files.newTab : t.files.downloads})</span>
        </QuietLink>
      }
      // Deleting can't be undone, and an image or a PDF only opens from its name.
      download={
        <IconButton
          label={t.files.download(file.name)}
          hint={t.files.downloadHint}
          nativeButton={false}
          render={
            <a href={file.url} download={file.name} aria-label={t.files.download(file.name)} />
          }
        >
          <DownloadIcon />
        </IconButton>
      }
      fate={
        file.remove_at ? (
          <span>{t.allFiles.unusedUntil(daysLeft(file.remove_at))}</span>
        ) : (
          <Uses uses={file.used_in} />
        )
      }
    />
  );
}

export function RemovedFileRow({ file, ...actions }: RowActions & { file: RemovedFile }) {
  const until = new Date(file.erase_at).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
  return (
    <Row
      {...actions}
      file={file}
      title={<span className="truncate text-sm font-semibold">{file.name}</span>}
      fate={<span>{t.allFiles.keptUntil(until)}</span>}
    />
  );
}
