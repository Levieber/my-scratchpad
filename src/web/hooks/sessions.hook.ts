import { useMutation, useQuery } from "@tanstack/react-query";

import { useOnline } from "@/web/hooks/online.hook";
import { api, type Session } from "@/web/lib/api";
import { authHint } from "@/web/lib/auth-hint";
import { handle } from "@/web/lib/failures";
import { keys, POLL_MS, queryClient } from "@/web/lib/queries";

/** The browsers signed in, and signing one out. */
export function useSessions() {
  const online = useOnline();
  const { data, isError } = useQuery({
    queryKey: keys.sessions,
    queryFn: api.sessions,
    refetchInterval: POLL_MS,
    // A server that asks for no token has no devices to list.
    enabled: authHint() !== "none",
  });
  const signOut = useMutation({
    mutationFn: async (session: Session) => {
      if (!session.current) {
        await api.revokeSession(session.id);
        return;
      }
      await api.signOut();
    },
    onError: handle,
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.sessions }),
  });
  return {
    sessions: data ?? [],
    /** Whether there is a list to wait for, and it hasn't come or been refused (offline it is neither). */
    loading: data === undefined && (!isError || !online) && authHint() !== "none",
    signOut: signOut.mutate,
    busy: signOut.isPending,
  };
}
