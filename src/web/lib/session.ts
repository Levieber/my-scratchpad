// The app's one editor session, on the outbox and syncer of this browser (storage.ts), and how
// what it sends settles into the read cache (queries.ts).
import { newId } from "@/shared/ids";
import { api, Offline, Unauthorized } from "@/web/lib/api";
import { editorModes } from "@/web/lib/editor-prefs";
import { EditorSession } from "@/web/lib/editor-session";
import { refusal } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";
import { queryClient, refetchNotes, settle } from "@/web/lib/queries";
import { authState, gate } from "@/web/lib/session-gate";
import { outbox, syncer } from "@/web/lib/storage";

syncer.onSettled(settle);

export const session = new EditorSession({
  outbox,
  syncer,
  newId,
  modes: editorModes,
  onSynced: (result) => {
    if (result.status === "done" || result.status === "error") void refetchNotes();
  },
});

// Earlier builds kept the token where any script on the page could read it. It is not traded for a
// session: the person signs in once, and may have changed the token since.
try {
  localStorage.removeItem("pad-token");
} catch {}

/**
 * Hands the editor what a field saves only on being left (a `pad-input` block), which unmounting
 * it would not.
 */
export function leaveField() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/**
 * Puts what was typed in the outbox, sending nothing, before the editor goes without being left:
 * the tab closing, or the sign-in screen taking its place.
 */
export function keepTyped() {
  leaveField();
  session.commit();
}

// What was read signed in goes from memory too, so whoever signs in next is shown only what the
// server answers them. Unsent edits are not part of it: they stay in the outbox.
authState.subscribe(() => {
  if (authState.get() !== "out") return;
  keepTyped();
  queryClient.removeQueries();
});

/** Signs in with the token the person typed. Answers why it couldn't, worded for them, or null. */
export async function signIn(token: string) {
  try {
    // A refusal still on its way expires the cookies by name, the new session's too if it lands
    // after them. Aborting wouldn't stop it: through the service worker the request goes on.
    await gate.drained(10_000);
    await api.signIn(token);
  } catch (e) {
    if (e instanceof Unauthorized) return t.shell.wrongToken;
    if (e instanceof Offline) return t.shell.signInOffline;
    // Anything else, such as a proxy's error page, still has to be said.
    return refusal(e) || t.shell.signInOffline;
  }
  return null;
}
