import { api } from "@/app/ui/helpers/api";
import { keys, queryClient } from "@/app/ui/helpers/queries";
// The checklist's steps that write nothing, a link followed and a search run: only the app sees
// the person take them, so it tells the server.
import type { Onboarding, ReportedStep } from "@/modules/docs/domain/onboarding";
import { logError } from "@/shared/ui/helpers/error-log";

export const onboardingQuery = { queryKey: keys.onboarding, queryFn: api.onboarding };

/** Shows the checklist a change answered; a poll already on its way holds the one from before. */
export function keepOnboarding(now: Onboarding) {
  void queryClient.cancelQueries({ queryKey: keys.onboarding });
  queryClient.setQueryData(keys.onboarding, now);
}

/**
 * Reports a step, while the checklist is open and has it left to do: most accounts are long past
 * it, and send nothing. A failure is only logged, as the next link or search reports it again.
 */
export async function reportStep(step: ReportedStep) {
  try {
    const { dismissed, steps } = await queryClient.query({
      ...onboardingQuery,
      staleTime: "static",
    });
    if (dismissed || steps.some(({ name, done }) => name === step && done)) return;
    keepOnboarding(await api.updateOnboarding({ done: [step] }));
  } catch (e) {
    logError(e, "write", true);
  }
}
