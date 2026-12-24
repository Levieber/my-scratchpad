// What the app does with an error nothing caught: a rejected promise or an exception outside
// rendering (a render error is the boundary's, shared/ui/components/messages/error-boundary.tsx). Told once, however
// often it repeats: the same failure again says nothing more.
import { Offline, Unauthorized } from "@/shared/ui/helpers/api-error";
import { logError } from "@/shared/ui/helpers/error-log";
import { Store } from "@/shared/ui/helpers/store";

/** Whether something uncaught has happened since the page opened: what the notice follows. */
export const uncaught = new Store(false);

// Chrome reports a resize observer that needed another frame as an error; nothing is wrong.
const BENIGN = /ResizeObserver loop/;

/**
 * Offline is on screen already (the footer) and a missing session is the sign-in screen, which
 * the refusal itself brings up (session-gate.ts): neither is a crash.
 */
export function reportUncaught(e: unknown) {
  if (e instanceof Unauthorized || e instanceof Offline) return;
  if (typeof e === "string" && BENIGN.test(e)) return;
  logError(e, "uncaught", true);
  uncaught.set(true);
}

export function watchUncaught() {
  window.addEventListener("error", (event) => {
    if (BENIGN.test(event.message)) return;
    reportUncaught(event.error ?? event.message);
  });
  window.addEventListener("unhandledrejection", (event) => reportUncaught(event.reason));
}
