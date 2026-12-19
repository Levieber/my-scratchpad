import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { ApiError, api } from "@/web/lib/api";
import type { ConsentAnswer } from "@/web/lib/api-access";
import { handle } from "@/web/lib/failures";
import { keys } from "@/web/lib/queries";

/**
 * An app's sign-in request, the page's own query string: what the server made of it, and the
 * person's answer, which sends the browser on (to the app, with a code, or with a refusal).
 */
export function useConsent() {
  const query = location.search;
  const { data, error } = useQuery({
    queryKey: keys.authorization(query),
    queryFn: () => api.authorization(query),
    // A refused request stays refused, and an allowed one is read once: nothing to poll or retry.
    retry: false,
    staleTime: Infinity,
  });
  const answer = useMutation({
    mutationFn: (given: ConsentAnswer) => api.answerAuthorization(query, given),
    onSuccess: ({ redirect_to }) => location.assign(redirect_to),
    onError: handle,
  });
  // What the app asked to be recorded as, until the person says otherwise.
  const [chosen, choose] = useState<Partial<Pick<ConsentAnswer, "as" | "author">>>({});
  const writer = {
    as: chosen.as ?? (data?.as_human ? "human" : "app"),
    author: chosen.author ?? data?.author ?? "",
  };
  return {
    request: data,
    /** Who its changes will be recorded as. */
    writer,
    setWriter: (next: typeof chosen) => choose((before) => ({ ...before, ...next })),
    /** Why the server won't take the request, when it won't. */
    refusal: error instanceof ApiError && error.status < 500 ? error.message : undefined,
    answer: (decision: ConsentAnswer["decision"]) => {
      if (!answer.isPending && !answer.isSuccess) answer.mutate({ decision, ...writer });
    },
    /** The answer being sent, or the redirect after it, so neither button can be pressed twice. */
    answering: answer.isPending || answer.isSuccess ? answer.variables?.decision : undefined,
    sent: answer.isSuccess,
  };
}
