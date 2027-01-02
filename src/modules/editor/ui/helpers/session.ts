import { api, Offline, TimedOut, Unauthorized } from "@/app/ui/helpers/api";
import { refusal } from "@/app/ui/helpers/failures";
import { queryClient, settle } from "@/app/ui/helpers/queries";
import { refetchNotes } from "@/app/ui/helpers/refetch-notes";
import { authState } from "@/modules/access/ui/helpers/session-gate";
import { editorModes } from "@/modules/editor/ui/helpers/editor-prefs";
import { EditorSession } from "@/modules/editor/ui/helpers/editor-session";
import { outbox, syncer } from "@/modules/offline/ui/helpers/storage";
// The app's one editor session, on the outbox and syncer of this browser (storage.ts), and how
// what it sends settles into the read cache (queries.ts).
import { newId } from "@/shared/domain/ids";
import { t } from "@/shared/ui/helpers/lang";

syncer.onSettled(settle);

export const session = new EditorSession({
  outbox,
  syncer,
  newId,
  modes: editorModes,
  onSynced: (result) => {
    // A save that landed dropped the reads under way (`settle`), even if the next got no answer.
    const landed = result.status === "offline" && result.landed;
    if (landed || result.status === "done" || result.status === "error") void refetchNotes();
  },
});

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

import { ApiError } from "@/shared/ui/helpers/api-error";

/** Why a sign-in or setup failed: worded for the person, and whether it is the connection (a warning). */
export type SignInFailure = { message: string; offline: boolean };

const describeAuthError = (e: unknown, wrongMessage: string): SignInFailure => {
  if (e instanceof Unauthorized) return { message: wrongMessage, offline: false };
  if (e instanceof ApiError && e.status === 429)
    return { message: t.shell.tooManyAttempts, offline: false };
  return { message: refusal(e), offline: e instanceof Offline || e instanceof TimedOut };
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
