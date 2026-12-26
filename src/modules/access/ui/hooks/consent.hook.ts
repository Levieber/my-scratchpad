import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { api, explain, isRefusal } from "@/app/ui/helpers/api";
import type { ConsentAnswer } from "@/app/ui/helpers/api-access";
import { handle } from "@/app/ui/helpers/failures";
import { keys } from "@/app/ui/helpers/queries";
import { limitTag } from "@/modules/access/domain/limit";
import { canBeLimited } from "@/modules/access/ui/helpers/limit";

/**
 * An app's own scheme (`raycast://…`), not a web address: the browser hands the answer to the app
 * and stays on this page, which then has nothing left to wait for.
 */
const isAppScheme = (uri: string) => !["http:", "https:"].includes(new URL(uri).protocol);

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
    onSuccess: ({ redirect_to }, { decision }) => {
      location.assign(redirect_to);
      if (isAppScheme(redirect_to)) setFinished(decision);
    },
    onError: handle,
  });
  // What the app asked to be recorded as, until the person says otherwise.
  const [chosen, choose] = useState<Partial<Pick<ConsentAnswer, "as" | "author">>>({});
  // The address may ask for a limit itself, which is shown for the person to keep or change.
  const [limitedTo, setLimitedTo] = useState(new URLSearchParams(query).get("limit_tag") ?? "");
  const [finished, setFinished] = useState<ConsentAnswer["decision"]>();
  const writer = {
    as: chosen.as ?? (data?.as_human ? "human" : "app"),
    author: chosen.author ?? data?.author ?? "",
  };
  const limitable = data !== undefined && canBeLimited(data.scopes);
  return {
    request: data,
    /** The tag it is limited to as typed; undefined when it asks for more than reading. */
    limitedTo: limitable ? limitedTo : undefined,
    setLimitedTo,
    /** Who its changes will be recorded as. */
    writer,
    setWriter: (next: typeof chosen) => choose((before) => ({ ...before, ...next })),
    /** Why the server won't take the request, when it won't. */
    refusal: isRefusal(error) ? explain(error) : undefined,
    answer: (decision: ConsentAnswer["decision"]) => {
      if (!answer.isPending && !answer.isSuccess)
        answer.mutate({
          decision,
          ...writer,
          ...(limitable && { limit_tag: limitTag(limitedTo) }),
        });
    },
    /** The answer being sent, or the redirect after it, so neither button can be pressed twice. */
    answering: answer.isPending || answer.isSuccess ? answer.variables?.decision : undefined,
    sent: answer.isSuccess,
    /** The answer, once it went to an app that took it from the browser: this tab is done. */
    finished,
  };
}
