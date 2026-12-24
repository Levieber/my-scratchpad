// What the app does with a failure no component words itself.
import { toast } from "sonner";

import { explain, isRefusal, Offline, TimedOut, Unauthorized } from "@/app/ui/helpers/api";
import { reportableId, wording } from "@/shared/ui/helpers/api-error";
import { logError } from "@/shared/ui/helpers/error-log";
import { t } from "@/shared/ui/helpers/lang";
import { wholeId } from "@/shared/ui/helpers/whole-id";

/**
 * What an action reads again once it has ended, as its `onSettled`: the action keeps working
 * until the read is in, so its row doesn't come back to life while it still shows the old state.
 * Not after a timeout: a server that didn't answer the action would make this read wait as long
 * again, so it goes on behind the spinner's back. `verify`, given what the action was asked, says
 * from what the read brought what happened: the words for a success, `false` for not done, or
 * `undefined` where it can't be told (the generic warning stays).
 */
export const thenRead =
  <V>(read: () => Promise<unknown>, verify?: (variables: V) => string | false | undefined) =>
  (_data: unknown, e: unknown, variables: V): Promise<unknown> | undefined => {
    const reading = read();
    if (!(e instanceof TimedOut)) return reading;
    // What the read shows says whether the action that got no answer happened: the toast that
    // said it might have is replaced by what is now known. A read that fails leaves it as it was.
    void reading.then(
      () => {
        const verdict = verify?.(variables);
        if (verdict === undefined) return;
        if (verdict) toast.success(verdict, { id: "timed-out" });
        else toast.warning(t.shell.notDone, { id: "timed-out" });
      },
      () => {},
    );
    return undefined;
  };

/** Says an action worked, when nothing on screen already shows it. */
export const done = (message: string) => toast.success(message, { id: message });

/** How long a toast stays when nothing asks for longer: Sonner's own time, which it doesn't export. */
const TOAST_MS = 4_000;

/** Copies a request's id from the toast that shows it, which goes once the id is copied. */
async function copyId(id: string, from: string) {
  try {
    await navigator.clipboard.writeText(id);
    toast.dismiss(from);
    done(t.shell.requestIdCopied);
  } catch {
    toast.error(t.shell.requestIdNotCopied, { id: "request-id" });
  }
}

/**
 * Offline is already on screen (the footer), and a missing token on the sign-in screen, which the
 * refusal itself brings up (session-gate.ts). The
 * API's refusals are the person's to act on (a pin over the limit, say); the same one again
 * replaces it rather than piling up. One with a request's id to report stays until it is closed:
 * there is no copying what goes by itself.
 */
function tell(e: unknown) {
  if (e instanceof Unauthorized || e instanceof Offline) return;
  // What the action did is unknown, and its screen reads it again: the toast says to look.
  if (e instanceof TimedOut) toast.warning(t.shell.timedOut, { id: "timed-out" });
  else {
    const words = wording(e);
    const id = reportableId(e);
    // Each option is said either way: a toast that replaces another keeps what it leaves out.
    toast.error(words, {
      id: words,
      description: id ? wholeId(t.shell.requestId(id)) : null,
      duration: id ? Infinity : TOAST_MS,
      closeButton: !!id,
      action: id
        ? {
            label: t.common.copy,
            onClick: (event) => {
              event.preventDefault();
              void copyId(id, words);
            },
          }
        : null,
    });
  }
}

/** A failed action: told in a toast, and logged. */
export function handle(e: unknown) {
  logError(e, "write", true);
  tell(e);
}

/**
 * A failed read: logged, and told in a toast only when the notice that stands where its content
 * would be (failed-reads.ts) doesn't say it.
 */
export function handleRead(e: unknown) {
  logError(e, "read", true);
  if (e instanceof TimedOut || isRefusal(e)) tell(e);
}

/** A failed action whose own screen says why: logged, and answered in the person's words. */
export function refusal(e: unknown) {
  logError(e, "write", true);
  return explain(e);
}
