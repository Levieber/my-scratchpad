import { Trash2Icon } from "lucide-react";
import { useState } from "react";

import { TRASH_DAYS } from "@/shared/trash";
import { ConfirmDialog } from "@/web/components/shell/confirm-dialog";
import { ListMessage } from "@/web/components/shell/list-message";
import { Page, PageHeader, PageSection } from "@/web/components/shell/page";
import { layoutLabel } from "@/web/components/views/view-menu";
import { PageNav } from "@/web/components/workspace/page-nav";
import { useOnline } from "@/web/hooks/online.hook";
import { useTrash, useTrashActions, useTrashAuthors } from "@/web/hooks/trash.hook";
import { plural } from "@/web/lib/listing";

import { type TrashItem, TrashRow } from "./trash-row";

/**
 * Recently deleted: every note and view deleted in the last 30 days, to restore or to delete
 * forever, which asks first and says the backups still have it.
 */
export function TrashPage() {
  const trash = useTrash();
  const online = useOnline();
  const actions = useTrashActions();
  const [ending, setEnding] = useState<TrashItem | null>(null);
  const [named, setNamed] = useState<TrashItem | null>(null);
  const [emptying, setEmptying] = useState(false);
  if (ending && ending !== named) setNamed(ending);

  const items: TrashItem[] = trash
    ? [
        ...trash.notes.map((n) => ({
          kind: "note" as const,
          id: n.id,
          name: n.title || "Untitled",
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

  const restore = (item: TrashItem) =>
    item.kind === "note" ? actions.restoreNote(item.id) : actions.restoreView(item.id);
  const purge = (item: TrashItem) =>
    item.kind === "note" ? actions.purgeNote(item.id) : actions.purgeView(item.id);

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          title="Trash"
          leading={<PageNav />}
          actions={
            items.length > 0
              ? [
                  {
                    value: "empty",
                    label: "Empty trash",
                    icon: <Trash2Icon />,
                    destructive: true,
                    disabled: !online || actions.busy,
                  },
                ]
              : []
          }
          onAction={(action) => {
            if (action === "empty") setEmptying(true);
          }}
        />
      }
    >
      <PageSection
        id="trash"
        title={items.length > 0 ? `Recently deleted · ${items.length}` : "Recently deleted"}
        description={`Notes and views deleted in the last ${days} days. Restore one as it was, with its history; after ${days} days it is deleted for good.`}
      >
        {!online && (
          <output className="text-sm text-destructive">Restoring needs the server.</output>
        )}
        {!trash ? (
          <ListMessage className="p-0">Loading…</ListMessage>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center max-wide:p-4">
            <p className="text-sm font-semibold">Trash is empty</p>
            <ListMessage className="mt-1 p-0">
              Deleted notes and views stay here for {days} days.
            </ListMessage>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <TrashRow
                key={`${item.kind}:${item.id}`}
                item={item}
                author={authors.get(`${item.kind}:${item.id}`)}
                disabled={!online || actions.busy}
                onRestore={() => restore(item)}
                onDelete={() => setEnding(item)}
              />
            ))}
          </ul>
        )}
      </PageSection>
      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(open) => !open && setEnding(null)}
        title={`Delete "${named?.name}" forever?`}
        description={
          <>
            {named?.kind === "view"
              ? "It can't be restored from here, and its name is free again."
              : "It can't be restored from here, nor its history."}{" "}
            It stays in the server's backups until they expire.
          </>
        }
        confirmLabel="Delete forever"
        destructive
        onConfirm={() => {
          if (ending) purge(ending);
        }}
      />
      <ConfirmDialog
        open={emptying}
        onOpenChange={setEmptying}
        title="Empty trash?"
        description={`Permanently delete ${plural(items.length, "item", "items")}? They can't be restored from here, nor their history. They stay in the server's backups until they expire.`}
        confirmLabel="Empty trash"
        destructive
        onConfirm={() => {
          if (trash) actions.emptyTrash(trash);
        }}
      />
    </Page>
  );
}
