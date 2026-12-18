import { useEffect } from "react";

import { followAddress } from "@/web/hooks/address.hook";
import { queryClient } from "@/web/lib/queries";
import { session, signIn, type SignInFailure } from "@/web/lib/session";
import { gate } from "@/web/lib/session-gate";
import { announceSignIn, onSignInElsewhere } from "@/web/lib/tab-signals";

/** What signing in does, here or in another tab: asks and sends again everything refused. */
function resume() {
  gate.signedIn();
  // The address may have moved while the sign-in screen showed (Back and Forward). After the
  // gate opens, as the note it names is read from the server.
  followAddress();
  void queryClient.invalidateQueries();
  void session.sync();
}

/**
 * Signing in from the sign-in screen, which also leaves it once another tab signs in. Answers why
 * it couldn't, worded for the person, or null.
 */
export function useSignIn() {
  useEffect(() => onSignInElsewhere(resume), []);

  return async (token: string): Promise<SignInFailure | null> => {
    const failed = await signIn(token);
    if (failed !== null) return failed;
    announceSignIn();
    resume();
    return null;
  };
}
