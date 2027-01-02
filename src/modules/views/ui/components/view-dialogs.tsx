import { useState } from "react";

import type { View } from "@/app/ui/helpers/api";
import { QueryProblems } from "@/modules/search/ui/components/query-problems";
import { isLayout } from "@/modules/views/domain/layouts";
import { useViewForm } from "@/modules/views/ui/hooks/view-form.hook";
import {
  changingSearch,
  deletingView,
  renamingView,
  useViewMutations,
} from "@/modules/views/ui/hooks/views.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Notice } from "@/shared/ui/components/messages/notice";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/overlays/dialog";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** Keeps the last view a dialog showed while it animates out. */
function useShown(store: typeof renamingView) {
  const view = useStore(store);
  const [shown, setShown] = useState<View | null>(null);
  if (view && view !== shown) setShown(view);
  return { view, shown };
}

/** Renames a view; it keeps its id. A name that can't be saved stays in the form, said why. */
export function RenameViewDialog() {
  const { view, shown } = useShown(renamingView);
  const { change } = useViewMutations();
  const { pending, tried, nameError, failed, edited, send } = useViewForm(renamingView, null);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<View | null>(null);
  if (view !== editing) {
    setEditing(view);
    setName(view?.name ?? "");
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
            if (next === view.name && !tried) {
              renamingView.set(null);
              return;
            }
            void send(() => change(view, { name: next }));
          }}
        >
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">{t.views.renameTitle(shown?.name)}</DialogTitle>
          </DialogHeader>
          <FormField label={t.views.viewName} error={nameError}>
            <Input
              value={name}
              readOnly={pending}
              maxLength={64}
              onValueChange={(next) => {
                edited();
                setName(next);
              }}
            />
          </FormField>
          {failed && <Notice tone="error">{failed}</Notice>}
          <Button type="submit" className="self-end" pending={pending}>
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
  const { change } = useViewMutations();
  const { pending, tried, failed, edited, send } = useViewForm(changingSearch, null);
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
            if (next === view.query && !tried) {
              changingSearch.set(null);
              return;
            }
            void send(() => change(view, { query: next }));
          }}
        >
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">
              {t.views.changeSearchTitle(shown?.name)}
            </DialogTitle>
          </DialogHeader>
          <FormField label={t.common.search}>
            <Input
              value={query}
              readOnly={pending}
              className="font-mono"
              onValueChange={(next) => {
                edited();
                setQuery(next);
              }}
            />
          </FormField>
          <QueryProblems q={query} />
          {failed && <Notice tone="error">{failed}</Notice>}
          <Button type="submit" className="self-end" pending={pending} disabled={!query.trim()}>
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
