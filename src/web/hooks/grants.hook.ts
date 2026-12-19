import { useMutation, useQuery } from "@tanstack/react-query";

import type { ConnectedApp } from "@/shared/oauth";
import { ApiError, api } from "@/web/lib/api";
import { authHint } from "@/web/lib/auth-hint";
import { handle, thenRead } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";
import { keys, POLL_MS, queryClient } from "@/web/lib/queries";

/** The apps signed in with OAuth, and disconnecting one. */
export function useGrants() {
  // A server that asks for no token has no apps to list.
  const open = authHint() === "none";
  const { data, error } = useQuery({
    queryKey: keys.grants,
    queryFn: api.grants,
    refetchInterval: POLL_MS,
    enabled: !open,
  });
  const disconnect = useMutation({
    mutationFn: (app: ConnectedApp) => api.revokeGrant(app.id),
    onError: handle,
    onSettled: thenRead(
      () => queryClient.invalidateQueries({ queryKey: keys.grants }),
      (app: ConnectedApp) => {
        const listed = queryClient.getQueryData<ConnectedApp[]>(keys.grants);
        if (!listed) return undefined;
        return listed.some((g) => g.id === app.id) ? false : t.settings.disconnected(app.name);
      },
    ),
  });
  // A refusal of the request (a 4xx) is toasted, not a failure to tell: nothing is on its way.
  const refused = error instanceof ApiError && error.status < 500;
  return {
    apps: data ?? [],
    loading: data === undefined && !open && !refused,
    open,
    // One at a time: a second click while one is on its way sends nothing.
    disconnect: (app: ConnectedApp) => {
      if (!disconnect.isPending) disconnect.mutate(app);
    },
    busy: disconnect.isPending,
    disconnecting: disconnect.isPending ? disconnect.variables : undefined,
  };
}
