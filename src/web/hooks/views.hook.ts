import { useMutation } from "@tanstack/react-query";

import { type Layout, mergePatch } from "@/shared/layouts";
import { useViews } from "@/web/hooks/notes.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { api, isApiError, type NewView, type View, type ViewPatch } from "@/web/lib/api";
import { handle } from "@/web/lib/failures";
import { keys, queryClient } from "@/web/lib/queries";
import { Store } from "@/web/lib/store";

import { offerUndo } from "./trash.hook";

const SAVING = "saving:";

/** The view being renamed, and the one waiting for the person to confirm its delete. */
export const renamingView = new Store<View | null>(null);
export const deletingView = new Store<View | null>(null);

/** Why a name can't be had: another view has it, or one in Recently deleted does. */
export type NameRefusal = "taken" | "inTrash";

const refusalOf = (e: unknown): NameRefusal | null =>
  isApiError(e, "viewExists") ? "taken" : isApiError(e, "viewNameInTrash") ? "inTrash" : null;

/** "Plans copy", else "Plans copy 2", … : the first name no view has, ignoring case. */
export function copyName(name: string, views: readonly View[]) {
  const taken = new Set(views.map((v) => v.name.toLowerCase()));
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? `${name} copy` : `${name} copy ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** A view shown before the server has it: it may yet be refused (a name already taken). */
export const isSaving = (view: View) => view.id.startsWith(SAVING);

export const sameQuery = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The view whose search is in force, if any. One still being saved isn't yet: it may be refused,
 * and the form naming it stays until it is.
 */
export function useActiveView() {
  const views = useViews();
  const { q } = useSearch();
  return views.find((v) => !isSaving(v) && sameQuery(v.query, q));
}

/** `view` as `patch` leaves it: the server merges options the same way (shared/layouts.ts). */
const patched = (view: View, { options, ...fields }: ViewPatch): View => ({
  ...view,
  ...fields,
  options: options ? (mergePatch(view.options, options) as View["options"]) : view.options,
});

/** Puts `change` in the views at once; what it returns undoes it. */
async function optimistic(change: (views: View[]) => View[]) {
  await queryClient.cancelQueries({ queryKey: keys.views });
  const before = queryClient.getQueryData<View[]>(keys.views);
  queryClient.setQueryData<View[]>(keys.views, (v = []) => change(v));
  return { before };
}

const rollback = (_e: unknown, _v: unknown, context: { before?: View[] | undefined } | undefined) =>
  queryClient.setQueryData(keys.views, context?.before);
const refetch = () => queryClient.invalidateQueries({ queryKey: keys.views });

/** Saving the search in force as a view, changing one and deleting one; all show at once. */
export function useViewMutations() {
  const { q } = useSearch();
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
      saveAs({ name, query: q.trim(), ...how }),
    /** The view as it is, under the first free "… copy" name. */
    duplicate: (view: View, views: readonly View[]) =>
      saveAs({
        name: copyName(view.name, views),
        query: view.query,
        layout: view.layout as Layout | null,
        options: view.options,
      }),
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
    /** To Recently deleted, with Undo offered for a few seconds. */
    remove: (view: View) =>
      offerUndo(`Deleted the view "${view.name}"`, remove.mutateAsync(view), () =>
        api.restoreView(view.id),
      ),
  };
}
