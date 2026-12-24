import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, type Note, type RecurringRule } from "@/app/ui/helpers/api";
import { handle, thenRead } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { t } from "@/shared/ui/helpers/lang";

/** The recurring notes from `GET /api/recurring`; undefined until the first response arrives. */
export const useRecurring = () =>
  useQuery({ queryKey: keys.recurring, queryFn: api.recurring, refetchInterval: POLL_MS }).data;

/** The schedule of the note `id`, when it is a recurring template. */
export const useScheduleOf = (id: string | undefined): RecurringRule | undefined =>
  useRecurring()?.find((r) => r.id === id);

// Both actions change the template (its `next:`), and Create now adds a note, so what shows them
// is read again.
const refresh = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.recurring }),
    queryClient.invalidateQueries({ queryKey: keys.notes }),
    queryClient.invalidateQueries({ queryKey: keys.spaces }),
  ]);

/** "Create now" and "Skip next" for the recurring note `id`. */
export function useScheduleActions(id: string) {
  const create = useMutation({
    mutationFn: () => api.runRecurringNow(id),
    onSuccess: ({ created }) => {
      for (const note of created) toast.success(t.recurring.made(note.title));
    },
    onError: handle,
    onSettled: thenRead(refresh),
  });
  const skip = useMutation({
    mutationFn: () => api.skipRecurring(id),
    onSuccess: (template: Note) => {
      const next = template.tags.find((tag) => tag.startsWith("next:"))?.slice(5) ?? null;
      toast.success(t.recurring.skipped(next));
    },
    onError: handle,
    onSettled: thenRead(refresh),
  });
  return {
    createNow: () => {
      if (!create.isPending && !skip.isPending) create.mutate();
    },
    skipNext: () => {
      if (!create.isPending && !skip.isPending) skip.mutate();
    },
    pending: create.isPending || skip.isPending,
    creating: create.isPending,
    skipping: skip.isPending,
  };
}
