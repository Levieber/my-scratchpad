import { Clipboard, openExtensionPreferences, popToRoot, showToast, Toast } from "@raycast/api";

import { describeError, lacksPermission, signInAgain } from "./api";

/** What follows a new sign-in, such as reading again the list on the screen. */
type SignedIn = () => unknown;

const said = (error: unknown): Toast.Options => ({
  style: Toast.Style.Failure,
  ...describeError(error),
});

/**
 * Opens Raycast's sign-in screen, and says how it went. The person may not come back from it to
 * the same command, so whatever was typed has to be safe before.
 */
export async function askToSignInAgain(signedIn?: SignedIn) {
  try {
    await signInAgain();
  } catch (error) {
    const { title, message = title } = describeError(error);
    await showToast({ ...said(error), title: "You are still signed in as before", message });
    return;
  }
  await showToast({ style: Toast.Style.Success, title: "Signed in", message: "Try again" });
  await signedIn?.();
}

/** A failure, with a way to sign in again when that is what it takes. */
export const failed = (error: unknown, signedIn?: SignedIn): Toast.Options => ({
  ...said(error),
  ...(lacksPermission(error) && {
    primaryAction: { title: "Sign In Again", onAction: () => void askToSignInAgain(signedIn) },
  }),
});

const copyText = (written: readonly string[]) =>
  Clipboard.copy(written.filter((t) => t.trim()).join("\n\n"));

/** A failure with a way to keep the text: leaving the command or the form loses it. */
export const failedWith = (error: unknown, ...written: string[]): Toast.Options => ({
  ...said(error),
  primaryAction: { title: "Copy Text", onAction: () => void copyText(written) },
});

/** A form's save that failed. Signing in again copies its text first, in case the form is gone after. */
export function failedSave(
  error: unknown,
  written: readonly string[],
  signedIn?: SignedIn,
): Toast.Options {
  const options = failedWith(error, ...written);
  if (!lacksPermission(error)) return options;
  return {
    ...options,
    primaryAction: {
      title: "Copy Text and Sign In Again",
      onAction: () => void copyText(written).then(() => askToSignInAgain(signedIn)),
    },
    secondaryAction: options.primaryAction,
  };
}

/**
 * Reads again the list a form was opened from. `quiet` when a save may have happened: a failure to
 * read would replace the message that says so, and its way to keep the text.
 * `forget` empties it first: whoever signed in may be someone else.
 */
export type Reload = (how?: { quiet?: boolean; forget?: boolean }) => void;

/** What a form tells the list behind it once someone has signed in again. */
export const SOMEONE_NEW = { quiet: true, forget: true };

/** Leaves the command too: it goes on with the address it started with, and the notes from there. */
export async function changeServer() {
  await openExtensionPreferences();
  await popToRoot();
}
