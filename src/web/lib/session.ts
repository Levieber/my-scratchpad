// The app's one editor session, on the outbox and syncer of this browser (storage.ts), and how
// what it sends settles into the read cache (queries.ts).
import { newId } from "@/shared/ids";
import { api, Offline, TimedOut, Unauthorized } from "@/web/lib/api";
import { editorModes } from "@/web/lib/editor-prefs";
import { EditorSession } from "@/web/lib/editor-session";
import { refusal } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";
import { queryClient, refetchNotes, settle } from "@/web/lib/queries";
import { authState } from "@/web/lib/session-gate";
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

import { ApiError } from "@/web/lib/api-error";

/** Why a sign-in or setup failed: worded for the person, and whether it is the connection (a warning). */
export type SignInFailure = { message: string; offline: boolean };

const describeAuthError = (e: unknown, wrongMessage: string): SignInFailure => {
  if (e instanceof Unauthorized) return { message: wrongMessage, offline: false };
  if (e instanceof Offline) return { message: t.shell.signInOffline, offline: true };
  if (e instanceof TimedOut) return { message: t.shell.timedOut, offline: true };
  if (e instanceof ApiError && e.status === 429)
    return { message: t.shell.tooManyAttempts, offline: false };
  const message = refusal(e);
  return message ? { message, offline: false } : { message: t.shell.signInOffline, offline: true };
};

/** Signs in with username and password. Answers why it couldn't, or null. */
export async function signIn(username: string, password: string): Promise<SignInFailure | null> {
  try {
    await api.signIn(username, password);
  } catch (e) {
    return describeAuthError(e, t.shell.wrongCredentials);
  }
  return null;
}

/** Completes first-run owner setup and signs the owner in. Answers why it couldn't, or null. */
export async function setupOwner(input: {
  setup_token: string;
  username: string;
  password: string;
  name?: string;
}): Promise<SignInFailure | null> {
  try {
    await api.setupOwner(input);
  } catch (e) {
    return describeAuthError(e, t.shell.wrongSetupToken);
  }
  return null;
}
