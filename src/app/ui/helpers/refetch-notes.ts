import { keys, queryClient } from "@/app/ui/helpers/queries";

/** After a sync run: what the server now has, asked again. */
export const refetchNotes = () =>
  Promise.all(
    [
      keys.notes,
      keys.tags,
      keys.properties,
      keys.views,
      keys.pins,
      keys.spaces,
      keys.templates,
      keys.onboarding,
      keys.trash,
      keys.activity,
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
