import { useState } from "react";

import { FormField } from "@/web/components/shell/form-field";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/web/components/ui/dialog";
import { Input } from "@/web/components/ui/input";
import { layoutLabel } from "@/web/components/views/view-menu";
import { useSearch } from "@/web/hooks/search.hook";
import { useStore } from "@/web/hooks/store.hook";
import {
  changingSearch,
  deletingView,
  type NameRefusal,
  renamingView,
  useActiveView,
  useViewMutations,
} from "@/web/hooks/views.hook";
import type { View } from "@/web/lib/api";

/** Why a view's name was refused, in words the person can act on. */
export const refusedName = (refusal: NameRefusal | null) =>
  refusal === "taken"
    ? "A view with this name already exists"
    : refusal === "inTrash"
      ? "A view in Recently deleted has this name: restore it, or delete it permanently in Settings"
      : undefined;

/** Keeps the last view a dialog showed while it animates out. */
function useShown(store: typeof renamingView) {
  const view = useStore(store);
  const [shown, setShown] = useState<View | null>(null);
  if (view && view !== shown) setShown(view);
  return { view, shown };
}

/** Renames a view; it keeps its id. A name another view has stays in the form, said why. */
export function RenameViewDialog() {
  const { view, shown } = useShown(renamingView);
  const { rename } = useViewMutations();
  const [name, setName] = useState("");
  const [refusal, setRefusal] = useState<NameRefusal | null>(null);
  const [editing, setEditing] = useState<View | null>(null);
  if (view !== editing) {
    setEditing(view);
    setName(view?.name ?? "");
    setRefusal(null);
  }
  return (
    <Dialog open={view !== null} onOpenChange={(open) => !open && renamingView.set(null)}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const next = name.trim();
            if (!view || !next) return;
            if (next === view.name) {
              renamingView.set(null);
              return;
            }
            void (async () => {
              const result = await rename(view, next);
              if (result === "taken" || result === "inTrash") setRefusal(result);
              else renamingView.set(null);
            })();
          }}
        >
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">Rename "{shown?.name}"</DialogTitle>
          </DialogHeader>
          <FormField label="View name" error={refusedName(refusal)}>
            <Input
              value={name}
              maxLength={64}
              onChange={(e) => {
                setRefusal(null);
                setName(e.target.value);
              }}
            />
          </FormField>
          <Button type="submit" className="self-end">
            Rename
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Changes the search a view runs; it keeps its name, layout and options. */
export function ChangeSearchDialog() {
  const { view, shown } = useShown(changingSearch);
  const { update } = useViewMutations();
  const active = useActiveView();
  const { filter } = useSearch();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<View | null>(null);
  if (view !== editing) {
    setEditing(view);
    setQuery(view?.query ?? "");
  }
  return (
    <Dialog open={view !== null} onOpenChange={(open) => !open && changingSearch.set(null)}>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const next = query.trim();
            if (!view || !next) return;
            if (next !== view.query) {
              update(view, { query: next });
              // The view on screen follows its new search; otherwise it would stop being in force.
              if (active?.id === view.id) filter(next);
            }
            changingSearch.set(null);
          }}
        >
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">
              Change the search of "{shown?.name}"
            </DialogTitle>
          </DialogHeader>
          <FormField label="Search">
            <Input value={query} className="font-mono" onChange={(e) => setQuery(e.target.value)} />
          </FormField>
          <Button type="submit" className="self-end" disabled={!query.trim()}>
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Asks before a view goes to Recently deleted, saying what it held: its search and layout. */
export function DeleteViewDialog() {
  const { view, shown } = useShown(deletingView);
  const { remove } = useViewMutations();
  return (
    <AlertDialog open={view !== null} onOpenChange={(open) => !open && deletingView.set(null)}>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            Delete the view "{shown?.name}"?
          </AlertDialogTitle>
          <AlertDialogDescription>
            It shows <code className="font-mono wrap-anywhere">{shown?.query}</code> as{" "}
            {shown?.layout ? `a ${layoutLabel(shown.layout).toLowerCase()}` : "each device chooses"}
            . Your notes stay; only this saved view goes. You can undo, or restore it for 30 days.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (view) remove(view);
              deletingView.set(null);
            }}
          >
            Delete view
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
