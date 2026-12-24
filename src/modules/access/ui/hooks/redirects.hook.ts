import { useMutation, useQuery } from "@tanstack/react-query";

import { isRefusal, api } from "@/app/ui/helpers/api";
import { handle, thenRead } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import type { OAuthRedirects, UserRedirect } from "@/modules/access/domain/oauth";
import { authHint } from "@/modules/access/ui/helpers/auth-hint";
import { t } from "@/shared/ui/helpers/lang";

/** Redirect URIs allowed by the server and trusted by this account, with add/remove mutations. */
export function useRedirects() {
  const open = authHint() === "none";
  const { data, error } = useQuery({
    queryKey: keys.redirects,
    queryFn: api.redirects,
    refetchInterval: POLL_MS,
    enabled: !open,
  });
  const add = useMutation({
    mutationFn: (redirectUri: string) => api.addRedirect(redirectUri),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.redirects }),
  });
  const remove = useMutation({
    mutationFn: (item: UserRedirect) => api.removeRedirect(item.id),
    onError: handle,
    onSettled: thenRead(
      () => queryClient.invalidateQueries({ queryKey: keys.redirects }),
      (item: UserRedirect) => {
        const listed = queryClient.getQueryData<OAuthRedirects>(keys.redirects);
        if (!listed) return undefined;
        return listed.user.some((r) => r.id === item.id)
          ? false
          : t.settings.redirectRemoved(item.redirect_uri);
      },
    ),
  });
  const refused = isRefusal(error);
  return {
    env: data?.env ?? [],
    user: data?.user ?? [],
    loading: data === undefined && !open && !refused,
    open,
    add: (redirectUri: string) => add.mutateAsync(redirectUri),
    adding: add.isPending,
    remove: (item: UserRedirect) => {
      if (!remove.isPending) remove.mutate(item);
    },
    busy: remove.isPending,
    removing: remove.isPending ? remove.variables : undefined,
  };
}
