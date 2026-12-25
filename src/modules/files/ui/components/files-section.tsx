import { useState } from "react";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { UNUSED_DAYS } from "@/modules/files/domain/files";
import type { FileList, FileUse, ListedFile, RemovedFile } from "@/modules/files/domain/schemas";
import { FileRow, RemovedFileRow } from "@/modules/files/ui/components/file-row";
import { useDeleteFile, useFiles } from "@/modules/files/ui/hooks/files.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { ShowAll } from "@/shared/ui/components/content/show-all";
import { SingleChoice, SingleChoiceItem } from "@/shared/ui/components/controls/choice";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { formatBytes } from "@/shared/ui/helpers/format-bytes";
import { t } from "@/shared/ui/helpers/lang";
import { useShowAll } from "@/shared/ui/hooks/show-all.hook";

/** Rows drawn before the rest is asked for. */
const ROWS = 50;

type Shown = "all" | "unused" | "history" | "removed";
type Ending = { id: string; name: string; used_in?: readonly FileUse[] };

/** Every file of the account: what uses it, when an unused one goes, and deleting one before that. */
export function FilesSection() {
  const { data, loading, error } = useFiles();
  const online = useOnline();
  return (
    <SettingsSection
      id="files"
      title={t.allFiles.title}
      description={t.allFiles.description(UNUSED_DAYS)}
      unavailable={!online && t.allFiles.offline}
    >
      {loading && <Loading shape="rows" />}
      {error && <Notice tone="error">{error}</Notice>}
      {data && !data.enabled && (
        <AlertCard slot="pad-files-off" tone="warning">
          {t.allFiles.off}
        </AlertCard>
      )}
      {data?.enabled && <Files list={data} online={online} />}
    </SettingsSection>
  );
}

function Files({ list, online }: { list: FileList; online: boolean }) {
  const [chosen, setShown] = useState<Shown>("all");
  const [ending, setEnding] = useState<Ending | null>(null);
  // Kept while the dialog closes, so its text doesn't change on the way out.
  const [named, setNamed] = useState<Ending | null>(null);
  if (ending && ending !== named) setNamed(ending);
  const { remove, deleting } = useDeleteFile();

  const unused = list.files.filter((file) => file.remove_at);
  // A note keeps its versions for as long as it is there, so these never go by themselves.
  const history = list.files.filter(
    ({ used_in }) =>
      used_in.some((use) => use.where === "history") &&
      !used_in.some((use) => use.where === "note"),
  );
  const { removed } = list;
  const lists = { all: list.files, unused, history, removed };
  // The last one of a kind was deleted: its choice is gone with it.
  const shown = chosen === "unused" || lists[chosen].length ? chosen : "all";
  const files: readonly (ListedFile | RemovedFile)[] = lists[shown];
  const rows = useShowAll(files, ROWS);
  const actions = (file: Ending) => ({
    deleting,
    disabled: !online,
    onDelete: () => setEnding(file),
  });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <SingleChoice<Shown>
          variant="outline"
          size="sm"
          className="flex-wrap"
          aria-label={t.allFiles.show}
          value={shown}
          onValueChange={setShown}
        >
          <SingleChoiceItem value="all">{t.allFiles.all(list.files.length)}</SingleChoiceItem>
          <SingleChoiceItem value="unused">{t.allFiles.unused(unused.length)}</SingleChoiceItem>
          {history.length > 0 && (
            <SingleChoiceItem value="history">
              {t.allFiles.history(history.length)}
            </SingleChoiceItem>
          )}
          {removed.length > 0 && (
            <SingleChoiceItem value="removed">
              {t.allFiles.removed(removed.length)}
            </SingleChoiceItem>
          )}
        </SingleChoice>
        <span className="text-xs text-muted-foreground tabular-nums">
          {t.allFiles.used(formatBytes(list.used_bytes), formatBytes(list.quota_bytes))}
        </span>
      </div>
      {shown === "history" && (
        <p className="text-caption text-muted-foreground">{t.allFiles.historyExplained}</p>
      )}
      {shown === "removed" && (
        <p className="text-caption text-muted-foreground">{t.allFiles.removedExplained}</p>
      )}
      {files.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {shown === "unused" ? t.allFiles.noneUnused : t.allFiles.none}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.shown.map((file) =>
            "removed_at" in file ? (
              <RemovedFileRow key={file.id} file={file} {...actions(file)} />
            ) : (
              <FileRow key={file.id} file={file} {...actions(file)} />
            ),
          )}
        </ul>
      )}
      {rows.cut && (
        <ShowAll all={t.allFiles.showAll(files.length)} {...rows.toggle} className="self-start" />
      )}
      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(open) => !open && setEnding(null)}
        title={t.trash.foreverTitle(named?.name)}
        description={
          <>
            {t.allFiles.deleteExplained}
            {named?.used_in?.length ? ` ${t.allFiles.deleteLeavesGaps}` : null}
          </>
        }
        confirmLabel={t.trash.forever}
        destructive
        onConfirm={() => ending && remove(ending)}
      />
    </>
  );
}
