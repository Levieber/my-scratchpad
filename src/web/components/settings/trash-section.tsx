import { useState } from "react";

import { SettingsSection } from "@/web/components/settings/settings-section";
import { ListMessage } from "@/web/components/shell/list-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/web/components/ui/alert-dialog";
import { Button } from "@/web/components/ui/button";
import { layoutLabel } from "@/web/components/views/view-menu";
import { useOnline } from "@/web/hooks/online.hook";
import { useTrash, useTrashActions } from "@/web/hooks/trash.hook";
import { ago } from "@/web/lib/listing";

/** One thing in the trash, as the section lists it and acts on it. */
type Item = { kind: "note" | "view"; id: string; name: string; detail: string; deleted_at: string };

const day = (iso: string) => new Date(iso).toLocaleDateString();

/**
 * Recently deleted: every note and view deleted in the last 30 days, to restore or to delete
 * permanently, which asks first and says the backups still have it.
 */
export function TrashSection() {
  const trash = useTrash();
  const online = useOnline();
  const actions = useTrashActions();
  const [ending, setEnding] = useState<Item | null>(null);
  const [named, setNamed] = useState<Item | null>(null);
  if (ending && ending !== named) setNamed(ending);
  if (!trash) return null;

  const items: Item[] = [
    ...trash.notes.map((n) => ({
      kind: "note" as const,
      id: n.id,
      name: n.title || "Untitled",
      detail: `note · deleted ${ago(n.deleted_at)} · gone ${day(n.purge_at)}`,
      deleted_at: n.deleted_at,
    })),
    ...trash.views.map((v) => ({
      kind: "view" as const,
      id: v.id,
      name: v.name,
      detail: `view · ${v.query} · ${layoutLabel(v.layout).toLowerCase()} · deleted ${ago(v.deleted_at)} · gone ${day(v.purge_at)}`,
      deleted_at: v.deleted_at,
    })),
  ].toSorted((a, b) => b.deleted_at.localeCompare(a.deleted_at));

  const restore = (item: Item) =>
    item.kind === "note" ? actions.restoreNote(item.id) : actions.restoreView(item.id);
  const purge = (item: Item) =>
    item.kind === "note" ? actions.purgeNote(item.id) : actions.purgeView(item.id);

  return (
    <SettingsSection
      id="trash"
      title="Recently deleted"
      description={`Notes and views deleted in the last ${trash.days} days. Restore one as it was, with its history; after ${trash.days} days it is deleted for good.`}
      unavailable={!online && "Restoring needs the server."}
    >
      {items.length === 0 ? (
        <ListMessage className="p-0">Nothing deleted in the last {trash.days} days.</ListMessage>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {items.map((item) => (
            <li
              key={`${item.kind}:${item.id}`}
              className="flex flex-wrap items-center gap-2 py-1.5 pr-1.5 pl-3"
            >
              {/* On a phone the buttons go under the name rather than squeezing it to a word. */}
              <span className="flex min-w-48 flex-1 flex-col">
                <span className="truncate">{item.name}</span>
                <span className="truncate text-xs text-muted-foreground">{item.detail}</span>
              </span>
              <span className="flex gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Restore "${item.name}"`}
                  disabled={!online || actions.busy}
                  onClick={() => restore(item)}
                >
                  Restore
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="hover:text-destructive"
                  aria-label={`Delete "${item.name}" permanently`}
                  disabled={!online || actions.busy}
                  onClick={() => setEnding(item)}
                >
                  Delete permanently
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={ending !== null} onOpenChange={(open) => !open && setEnding(null)}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">
              Delete "{named?.name}" permanently?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {named?.kind === "view"
                ? "It can't be restored from here, and its name is free again."
                : "It can't be restored from here, nor its history."}{" "}
              It stays in the server's backups until they expire.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (ending) purge(ending);
                setEnding(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
