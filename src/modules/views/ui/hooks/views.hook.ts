import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, type NewView, TimedOut, type View, type ViewPatch } from "@/app/ui/helpers/api";
import { handle } from "@/app/ui/helpers/failures";
import { keys, queryClient } from "@/app/ui/helpers/queries";
import { useViews } from "@/modules/notes/ui/hooks/notes.hook";
import { offerUndo } from "@/modules/notes/ui/hooks/trash.hook";
import { currentSearch, filterSearch, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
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

const readViews = () => queryClient.getQueryData<View[]>(keys.views) ?? [];

/** The search in force, if it is the view's. */
const inForce = (id: string) => {
  const { q } = currentSearch();
  return viewOf(readViews(), q)?.id === id ? q : null;
};

/**
 * Has `bring` put the view `id` on screen as it is now, and the search in force follow the view's:
 * otherwise the view on screen would stop being the one in force. `sent` is what `inForce` said
 * when the change was sent, since a poll may have brought the change before its answer.
 */
async function following(id: string, sent: string | null | undefined, bring: () => unknown) {
  const from = inForce(id) ?? sent;
  await bring();
  const now = readViews().find((v) => v.id === id);
  if (now && currentSearch().q === from && !sameQuery(now.query, from)) filterSearch(now.query);
}

/**
 * Saving the search in force as a view, changing one and deleting one. All show at once, but for
 * what a form sends (`change`): it waits for the answer.
 */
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
    onSuccess: (made, { name }) =>
      queryClient.setQueryData<View[]>(
        keys.views,
        (v) => v && [...v.filter((x) => x.id !== made.id && x.id !== `${SAVING}${name}`), made],
      ),
    onError: rollback,
    onSettled: () => void refetch(),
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
  // Not shown at once: a form that waits would else have to put the screen back when it fails, from
  // a list that a poll or an earlier unanswered try may have changed.
  const change = useMutation({
    mutationFn: ({ view, patch }: { view: View; patch: ViewPatch }) =>
      api.updateView(view.id, patch),
    onMutate: ({ view }) => inForce(view.id),
    onSuccess: (changed, _sent, from) =>
      following(changed.id, from, () =>
        queryClient.setQueryData<View[]>(keys.views, (v) =>
          v?.map((x) => (x.id === changed.id ? changed : x)),
        ),
      ),
    // One that got no answer may have happened: the read says. It isn't waited for, as the answer
    // is on screen, and a server in trouble could take as long again.
    onSettled: (_changed, e, { view }, from) =>
      void (e instanceof TimedOut ? following(view.id, from, refetch) : refetch()),
  });
  return {
    /** Saves the search in force. A failure is the form's to tell, as in `change`. */
    save: (name: string, how: Pick<NewView, "layout" | "options"> = {}) =>
      create.mutateAsync({ name, query: currentSearch().q.trim(), ...how }),
    /** The view as it is, under the first free "… copy" name, which the server picks. */
    duplicate: (view: View) => copy.mutate(view),
    /** Send only what changed, so what another client set survives. */
    update: (view: View, patch: ViewPatch) => update.mutate({ view, patch }),
    /** `update` for a form, which waits for the answer and says itself why it failed. */
    change: (view: View, patch: ViewPatch) => change.mutateAsync({ view, patch }),
    /** To the trash, with Undo offered for a few seconds. */
    remove: (view: View) =>
      offerUndo(t.views.deleted(view.name), remove.mutateAsync(view), () =>
        api.restoreView(view.id),
      ),
  };
}
