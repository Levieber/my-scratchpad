import { useMutation, useQuery } from "@tanstack/react-query";

import { ApiError, api, type Session } from "@/web/lib/api";
import { authHint } from "@/web/lib/auth-hint";
import { nameOf } from "@/web/lib/device";
import { handle, thenRead } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";
import { keys, POLL_MS, queryClient } from "@/web/lib/queries";

/** The browsers signed in, and signing one out. */
export function useSessions() {
  // A server that asks for no token has no devices to list.
  const open = authHint() === "none";
  const { data, error } = useQuery({
    queryKey: keys.sessions,
    queryFn: api.sessions,
    refetchInterval: POLL_MS,
    enabled: !open,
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
    onSettled: thenRead(
      () => queryClient.invalidateQueries({ queryKey: keys.sessions }),
      (session: Session) => {
        // Signing this device out ends the session the read would need: nothing to tell it from.
        if (session.current) return undefined;
        const listed = queryClient.getQueryData<Session[]>(keys.sessions);
        if (!listed) return undefined;
        return listed.some((s) => s.id === session.id)
          ? false
          : t.settings.signedOut(nameOf(session.user_agent));
      },
    ),
  });
  // A refusal of the request (a 4xx) is toasted, not a failure to tell: nothing is on its way.
  const refused = error instanceof ApiError && error.status < 500;
  return {
    sessions: data ?? [],
    /** Whether there is a list to wait for: not yet read, offline or failed (the screen says which), but not refused. */
    loading: data === undefined && !open && !refused,
    /** A server that asks for no token: anyone who reaches it may read and change the notes. */
    open,
    // One at a time: a second click while one is on its way sends nothing.
    signOut: (session: Session) => {
      if (!signOut.isPending) signOut.mutate(session);
    },
    busy: signOut.isPending,
    /** The device being signed out, so its own button can say so. */
    signingOut: signOut.isPending ? signOut.variables : undefined,
  };
}
