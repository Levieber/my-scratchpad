import { useEffect, useState } from "react";

import { api } from "@/app/ui/helpers/api";
import { queryClient } from "@/app/ui/helpers/queries";
import { followAddress } from "@/app/ui/hooks/address.hook";
import { gate, startedOver } from "@/modules/access/ui/helpers/session-gate";
import {
  session,
  setupOwner,
  signIn,
  type SignInFailure,
} from "@/modules/editor/ui/helpers/session";
import { announceSignIn, onSignInElsewhere } from "@/shared/ui/helpers/tab-signals";

/** What signing in does, here or in another tab: asks and sends again everything refused. */
function resume() {
  if (startedOver()) return;
  gate.signedIn();
  // The address may have moved while the sign-in screen showed (Back and Forward). After the
  // gate opens, as the note it names is read from the server.
  followAddress();
  void queryClient.invalidateQueries();
  void session.sync();
}

/**
 * Signing in or completing first-run setup from the sign-in screen, which also leaves it once
 * another tab signs in.
 */
export function useSignIn() {
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => onSignInElsewhere(resume), []);

  useEffect(() => {
    let active = true;
    void api
      .authStatus()
      .then((status) => {
        if (active) setNeedsSetup(status.needs_setup);
      })
      .catch(() => {
        // Leave normal sign-in visible when offline or unreachable.
      });
    return () => {
      active = false;
    };
  }, []);

  return {
    needsSetup,
    signIn: async (username: string, password: string): Promise<SignInFailure | null> => {
      const failed = await signIn(username, password);
      if (failed !== null) return failed;
      announceSignIn();
      resume();
      return null;
    },
    setup: async (input: {
      setup_token: string;
      username: string;
      password: string;
      name?: string;
    }): Promise<SignInFailure | null> => {
      const failed = await setupOwner(input);
      if (failed !== null) return failed;
      announceSignIn();
      resume();
      return null;
    },
  };
}
