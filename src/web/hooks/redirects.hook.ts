import { useMutation, useQuery } from "@tanstack/react-query";

import type { OAuthRedirects, UserRedirect } from "@/shared/oauth";
import { ApiError, api } from "@/web/lib/api";
import { authHint } from "@/web/lib/auth-hint";
import { handle, thenRead } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";
import { keys, POLL_MS, queryClient } from "@/web/lib/queries";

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
  const refused = error instanceof ApiError && error.status < 500;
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
