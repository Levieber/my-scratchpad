import { Trash2Icon, WifiOffIcon } from "lucide-react";
import { useState } from "react";

import { TRASH_DAYS } from "@/shared/trash";
import { ConfirmDialog } from "@/web/components/shell/confirm-dialog";
import { ListMessage } from "@/web/components/shell/list-message";
import { Loading } from "@/web/components/shell/loading";
import { Notice } from "@/web/components/shell/notice";
import { Page, PageHeader, PageSection } from "@/web/components/shell/page";
import { layoutLabel } from "@/web/components/views/view-menu";
import { PageNav } from "@/web/components/workspace/page-nav";
import { useOnline } from "@/web/hooks/online.hook";
import { useRefresh } from "@/web/hooks/refresh.hook";
import { isWorking, useTrash, useTrashActions, useTrashAuthors } from "@/web/hooks/trash.hook";
import { t } from "@/web/lib/lang";
import { keys } from "@/web/lib/queries";

import { type TrashItem, TrashRow } from "./trash-row";

/**
 * Recently deleted: every note and view deleted in the last 30 days, to restore or to delete
 * forever, which asks first and says the backups still have it.
 */
export function TrashPage() {
  const trash = useTrash();
  const online = useOnline();
  const actions = useTrashActions();
  const reload = useRefresh(keys.trash, keys.activity);
  const [ending, setEnding] = useState<TrashItem | null>(null);
  const [named, setNamed] = useState<TrashItem | null>(null);
  const [emptying, setEmptying] = useState(false);
  if (ending && ending !== named) setNamed(ending);

  const items: TrashItem[] = trash
    ? [
        ...trash.notes.map((n) => ({
          kind: "note" as const,
          id: n.id,
          name: n.title || t.common.untitled,
          deleted_at: n.deleted_at,
          purge_at: n.purge_at,
        })),
        ...trash.views.map((v) => ({
          kind: "view" as const,
          id: v.id,
          name: v.name,
          query: v.query,
          layout: layoutLabel(v.layout).toLowerCase(),
          deleted_at: v.deleted_at,
          purge_at: v.purge_at,
        })),
      ].toSorted((a, b) => b.deleted_at.localeCompare(a.deleted_at))
    : [];
  const authors = useTrashAuthors(items.length > 0);
  const days = trash?.days ?? TRASH_DAYS;

  const run = (op: "restore" | "purge", item: TrashItem) =>
    actions.run({ op, kind: item.kind, id: item.id, name: item.name });

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          title={t.shell.trash}
          leading={<PageNav />}
          actions={[
            reload.action,
            ...(items.length > 0
              ? [
                  {
                    value: "empty",
                    label: t.trash.emptyTrash,
                    icon: <Trash2Icon />,
                    destructive: true,
                    disabled: !online || actions.busy,
                  },
                ]
              : []),
          ]}
          onAction={(action) => {
            if (action === "empty") setEmptying(true);
            else if (action === "refresh") reload.refresh();
          }}
        />
      }
    >
      <PageSection
        id="trash"
        title={
          items.length > 0 ? t.trash.recentlyDeletedCount(items.length) : t.trash.recentlyDeleted
        }
        description={t.trash.description(days)}
      >
        {!online && (
          <Notice tone="warning" icon={WifiOffIcon}>
            {t.trash.offline}
          </Notice>
        )}
        {actions.work?.op === "empty" && <Notice tone="working">{t.trash.emptying}</Notice>}
        {!trash ? (
          <Loading shape="rows" />
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center max-wide:p-4">
            <p className="text-sm font-semibold">{t.trash.empty}</p>
            <ListMessage className="mt-1 p-0">{t.trash.emptyHint(days)}</ListMessage>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <TrashRow
                key={`${item.kind}:${item.id}`}
                item={item}
                author={authors.get(`${item.kind}:${item.id}`)}
                disabled={!online || actions.busy}
                working={
                  isWorking(actions.work, "restore", item.id)
                    ? "restore"
                    : isWorking(actions.work, "purge", item.id)
                      ? "purge"
                      : null
                }
                onRestore={() => run("restore", item)}
                onDelete={() => setEnding(item)}
              />
            ))}
          </ul>
        )}
      </PageSection>
      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(open) => !open && setEnding(null)}
        title={t.trash.foreverTitle(named?.name)}
        description={
          <>
            {named?.kind === "view" ? t.trash.viewGone : t.trash.noteGone} {t.trash.backups}
          </>
        }
        confirmLabel={t.trash.forever}
        destructive
        onConfirm={() => {
          if (ending) run("purge", ending);
        }}
      />
      <ConfirmDialog
        open={emptying}
        onOpenChange={setEmptying}
        title={t.trash.emptyTitle}
        description={t.trash.emptyDescription(items.length)}
        confirmLabel={t.trash.emptyTrash}
        destructive
        onConfirm={() => {
          if (trash) actions.run({ op: "empty", trash });
        }}
      />
    </Page>
  );
}
