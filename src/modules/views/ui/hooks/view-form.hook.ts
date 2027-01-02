import { useState } from "react";
import { toast } from "sonner";

import { isApiError, Offline, Unauthorized } from "@/app/ui/helpers/api";
import { handle, refusal } from "@/app/ui/helpers/failures";
import { dictionary, t } from "@/shared/ui/helpers/lang";
import type { Store } from "@/shared/ui/helpers/store";
import { useStore } from "@/shared/ui/hooks/store.hook";

type Sent = {
  /** Waiting for the server: the fields are read only, or what is typed meanwhile would be lost. */
  pending?: boolean;
  /** Sent before, so the server may hold another value than the form opened with. */
  tried?: boolean;
  /** Why the name can't be had, for its field: another view has it, or one in the trash does. */
  nameError?: string;
  /** Why it didn't go through, when what was typed isn't the reason. */
  failed?: string;
};

const nameRefused = (e: unknown) =>
  isApiError(e, "viewExists")
    ? dictionary.errors.viewExists
    : isApiError(e, "viewNameInTrash")
      ? t.views.nameInTrash
      : undefined;

/**
 * Sending the form of the dialog that `opened` holds open, one request at a time. The dialog
 * closes once the server has saved it: until then it holds the only copy of what was typed. The
 * person may close it meanwhile, or open it for another view, whose form the late answer leaves
 * alone: a failure is then told in a toast.
 */
export function useViewForm<T>(opened: Store<T>, closed: T) {
  const about = useStore(opened);
  const [sent, setSent] = useState<Sent>({});
  const [last, setLast] = useState(about);
  if (about !== last) {
    setLast(about);
    setSent({});
  }
  return {
    ...sent,
    /** What was typed changed, so what was said of it no longer holds. */
    edited: () => setSent(({ tried = false }) => ({ tried })),
    send: async (request: () => Promise<unknown>) => {
      if (sent.pending) return;
      setSent({ pending: true, tried: true });
      // Opened again for the same view, it is another form: the store alone can't tell them apart.
      let left = false;
      const unsubscribe = opened.subscribe(() => (left = true));
      try {
        await request();
        if (!left) opened.set(closed);
      } catch (e) {
        if (left) {
          // `handle` leaves this to the footer, which can't say that the form's change is lost.
          if (e instanceof Offline) toast.error(refusal(e));
          else handle(e);
        } else if (e instanceof Unauthorized) {
          // The sign-in screen took the app's place, and what was typed with it: left open, the
          // dialog would come back after the sign-in as if nothing had been sent.
          opened.set(closed);
        } else {
          const nameError = nameRefused(e);
          setSent({ tried: true, ...(nameError ? { nameError } : { failed: refusal(e) }) });
        }
      } finally {
        unsubscribe();
      }
    },
  };
}
