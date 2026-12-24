import { useState } from "react";

import type { View } from "@/app/ui/helpers/api";
import { QueryProblems } from "@/modules/search/ui/components/query-problems";
import { useSearch } from "@/modules/search/ui/hooks/search.hook";
import { isLayout } from "@/modules/views/domain/layouts";
import {
  changingSearch,
  deletingView,
  type NameRefusal,
  renamingView,
  useActiveView,
  useViewMutations,
} from "@/modules/views/ui/hooks/views.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/overlays/dialog";
import { dictionary, t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** Why a view's name was refused, in words the person can act on. */
export const refusedName = (refusal: NameRefusal | null) =>
  refusal === "taken"
    ? dictionary.errors.viewExists
    : refusal === "inTrash"
      ? t.views.nameInTrash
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
            <DialogTitle className="wrap-anywhere">{t.views.renameTitle(shown?.name)}</DialogTitle>
          </DialogHeader>
          <FormField label={t.views.viewName} error={refusedName(refusal)}>
            <Input
              value={name}
              maxLength={64}
              onValueChange={(next) => {
                setRefusal(null);
                setName(next);
              }}
            />
          </FormField>
          <Button type="submit" className="self-end">
            {t.views.rename}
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
              {t.views.changeSearchTitle(shown?.name)}
            </DialogTitle>
          </DialogHeader>
          <FormField label={t.common.search}>
            <Input value={query} className="font-mono" onValueChange={setQuery} />
          </FormField>
          <QueryProblems q={query} />
          <Button type="submit" className="self-end" disabled={!query.trim()}>
            {t.common.save}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Asks before a view goes to the trash, saying what it held: its search and layout. */
export function DeleteViewDialog() {
  const { view, shown } = useShown(deletingView);
  const { remove } = useViewMutations();
  return (
    <ConfirmDialog
      open={view !== null}
      onOpenChange={(open) => !open && deletingView.set(null)}
      title={t.views.deleteTitle(shown?.name)}
      description={
        <>
          {t.views.itShows} <code className="font-mono wrap-anywhere">{shown?.query}</code>{" "}
          {t.views.as}{" "}
          {isLayout(shown?.layout)
            ? t.views.aLayout(shown.layout)
            : (shown?.layout ?? t.views.eachDevice)}
          . {t.views.deleteRest}
        </>
      }
      confirmLabel={t.views.delete}
      destructive
      onConfirm={() => {
        if (view) remove(view);
      }}
    />
  );
}
