import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  api,
  isApiError,
  type NewView,
  TimedOut,
  type View,
  type ViewPatch,
} from "@/app/ui/helpers/api";
import { handle } from "@/app/ui/helpers/failures";
import { keys, queryClient } from "@/app/ui/helpers/queries";
import { useViews } from "@/modules/notes/ui/hooks/notes.hook";
import { offerUndo } from "@/modules/notes/ui/hooks/trash.hook";
import { currentSearch, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { mergeViewOptions } from "@/modules/views/domain/layouts";
import { t } from "@/shared/ui/helpers/lang";
import { Store } from "@/shared/ui/helpers/store";

const SAVING = "saving:";

/**
 * The view being renamed, the one whose search is being changed, and the one waiting for the
 * person to confirm its delete.
 */
export const renamingView = new Store<View | null>(null);
export const changingSearch = new Store<View | null>(null);
export const deletingView = new Store<View | null>(null);
/** Whether the search in force is being named, to save it as a view (name-view.tsx). */
export const namingView = new Store(false);

/** Why a name can't be had: another view has it, or one in the trash does. */
export type NameRefusal = "taken" | "inTrash";

const refusalOf = (e: unknown): NameRefusal | null =>
  isApiError(e, "viewExists") ? "taken" : isApiError(e, "viewNameInTrash") ? "inTrash" : null;

/** A view shown before the server has it: it may yet be refused (a name already taken). */
export const isSaving = (view: View) => view.id.startsWith(SAVING);

export const sameQuery = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether `name` names `view`, as an address does: by its name or its id. */
export const isNamed = (view: View, name: string) => view.id === name || sameQuery(view.name, name);

/**
 * The view that saves the search `q`, if any. One still being saved isn't it yet: it may be
 * refused, and the form naming it stays until it is.
 */
export const viewOf = (views: readonly View[], q: string) =>
  views.find((v) => !isSaving(v) && sameQuery(v.query, q));

/** The view whose search is in force, if any. */
export function useActiveView() {
  const { views } = useViews();
  return useSearchValue((s) => viewOf(views, s.q));
}

/**
 * The view whose notes are on the screen. While someone types over it, it is still this one until
 * the new search is asked: its board doesn't turn into a list under the first key.
 */
export function useShownView() {
  const { views } = useViews();
  return useSearchValue((s) => viewOf(views, s.asked));
}

/** `view` as `patch` leaves it: the server merges options the same way (views/domain/layouts.ts). */
const patched = (view: View, { options, ...fields }: ViewPatch): View => ({
  ...view,
  ...fields,
  options: options ? mergeViewOptions(view.options, options) : view.options,
});

/** Puts `change` in the views at once; what it returns undoes it. */
async function optimistic(change: (views: View[]) => View[]) {
  await queryClient.cancelQueries({ queryKey: keys.views });
  const before = queryClient.getQueryData<View[]>(keys.views);
  // Views not read yet stay so: seeded with this change alone, they would pass for every view.
  queryClient.setQueryData<View[]>(keys.views, (v) => v && change(v));
  return { before };
}

// A change that got no answer may have happened: it stays as shown, and the read after it says.
const rollback = (e: unknown, _v: unknown, context: { before?: View[] | undefined } | undefined) =>
  e instanceof TimedOut ? undefined : queryClient.setQueryData(keys.views, context?.before);
const refetch = () => queryClient.invalidateQueries({ queryKey: keys.views });

/** Saving the search in force as a view, changing one and deleting one; all show at once. */
export function useViewMutations() {
  const create = useMutation({
    mutationFn: (view: NewView) => api.createView(view),
    onMutate: (view) =>
      optimistic((v) => [
        ...v,
        {
          layout: null,
          options: {},
          ...view,
          id: `${SAVING}${view.name}`,
          created_at: new Date().toISOString(),
        },
      ]),
    onError: rollback,
    onSettled: refetch,
  });
  const update = useMutation({
    mutationFn: ({ view, patch }: { view: View; patch: ViewPatch }) =>
      api.updateView(view.id, patch),
    onMutate: ({ view, patch }) =>
      optimistic((v) => v.map((x) => (x.id === view.id ? patched(x, patch) : x))),
    onError: (e, vars, context) => {
      rollback(e, vars, context);
      handle(e);
    },
    onSettled: refetch,
  });
  // Not shown at once (the server picks the name), so a toast says it is working, then what it made.
  const copy = useMutation({
    mutationFn: (view: View) => api.copyView(view.id),
    onMutate: (view) => void toast.loading(t.views.duplicating(view.name), { id: "view-copy" }),
    onSuccess: (made) => void toast.success(t.views.duplicated(made.name), { id: "view-copy" }),
    onError: (e) => {
      toast.dismiss("view-copy");
      handle(e);
    },
    onSettled: refetch,
  });
  const remove = useMutation({
    mutationFn: (view: View) => api.deleteView(view.id),
    onMutate: (view) => optimistic((v) => v.filter((x) => x.id !== view.id)),
    onError: (e, view, context) => {
      rollback(e, view, context);
      handle(e);
    },
    onSettled: refetch,
  });
  // A name refused is the person's to fix in the form, so it isn't reported as a failure here.
  const rename = useMutation({
    mutationFn: ({ view, name }: { view: View; name: string }) => api.updateView(view.id, { name }),
    onMutate: ({ view, name }) =>
      optimistic((v) => v.map((x) => (x.id === view.id ? { ...x, name } : x))),
    onError: rollback,
    onSettled: refetch,
  });
  /** Saves a view, saying why a name was refused: the one failure the person can fix. */
  const saveAs = async (view: NewView) => {
    try {
      await create.mutateAsync(view);
      return "saved" as const;
    } catch (e) {
      const refusal = refusalOf(e);
      if (refusal) return refusal;
      handle(e);
      return "failed" as const;
    }
  };
  return {
    save: (name: string, how: Pick<NewView, "layout" | "options"> = {}) =>
      saveAs({ name, query: currentSearch().q.trim(), ...how }),
    /** The view as it is, under the first free "… copy" name, which the server picks. */
    duplicate: (view: View) => copy.mutate(view),
    /** Send only what changed, so what another client set survives. */
    update: (view: View, patch: ViewPatch) => update.mutate({ view, patch }),
    /** The same view (same id) under a new name, unless another has it. */
    rename: async (view: View, name: string) => {
      try {
        await rename.mutateAsync({ view, name });
        return "renamed" as const;
      } catch (e) {
        const refusal = refusalOf(e);
        if (refusal) return refusal;
        handle(e);
        return "failed" as const;
      }
    },
    /** To the trash, with Undo offered for a few seconds. */
    remove: (view: View) =>
      offerUndo(t.views.deleted(view.name), remove.mutateAsync(view), () =>
        api.restoreView(view.id),
      ),
  };
}
