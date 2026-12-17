import { useEffect } from "react";

import { followAddress } from "@/web/hooks/address.hook";
import { queryClient } from "@/web/lib/queries";
import { session, signIn } from "@/web/lib/session";
import { gate } from "@/web/lib/session-gate";

// Told to the other tabs of this browser, those waiting at the sign-in screen. Never the token:
// the cookie is theirs already.
const SIGNED_IN = "pad-signed-in";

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
  useEffect(() => {
    const channel = new BroadcastChannel(SIGNED_IN);
    channel.addEventListener("message", resume);
    return () => channel.close();
  }, []);

  return async (token: string) => {
    const failed = await signIn(token);
    if (failed !== null) return failed;
    const channel = new BroadcastChannel(SIGNED_IN);
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a BroadcastChannel has no target origin: it never leaves this one
    channel.postMessage(null);
    channel.close();
    resume();
    return null;
  };
}
