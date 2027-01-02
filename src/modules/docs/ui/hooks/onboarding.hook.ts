import { useMutation, useQuery } from "@tanstack/react-query";

import { api } from "@/app/ui/helpers/api";
import { done, handle, thenRead } from "@/app/ui/helpers/failures";
import { POLL_MS } from "@/app/ui/helpers/queries";
import { refetchNotes } from "@/app/ui/helpers/refetch-notes";
import { keepOnboarding, onboardingQuery } from "@/modules/docs/ui/helpers/onboarding";
import { t } from "@/shared/ui/helpers/lang";

/** The first-steps checklist; undefined until read. Asked again only while it is open. */
export const useOnboarding = () =>
  useQuery({
    ...onboardingQuery,
    refetchInterval: ({ state }) => (state.data?.dismissed ? false : POLL_MS),
  }).data;

/** Closes the checklist (`true`) or shows it on Home again. */
export function useDismissOnboarding() {
  const { mutate, isPending } = useMutation({
    mutationFn: (dismissed: boolean) => api.updateOnboarding({ dismissed }),
    onSuccess: (now) => {
      keepOnboarding(now);
      done(now.dismissed ? t.start.closed : t.start.reopened);
    },
    onError: handle,
  });
  return { dismiss: mutate, pending: isPending };
}

/** Adds the starter notes that aren't there, in the language the app is in. */
export function useStarterNotes() {
  const { mutate, isPending } = useMutation({
    mutationFn: api.addStarterNotes,
    onSuccess: ({ notes }) => done(t.start.added(notes.filter((n) => n.created).length)),
    onError: handle,
    onSettled: thenRead(refetchNotes),
  });
  return { add: () => mutate(), pending: isPending };
}
