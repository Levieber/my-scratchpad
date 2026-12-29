import { Clipboard, showToast, Toast } from "@raycast/api";

import { describeError, lacksPermission, signInAgain } from "./api";

/** What follows a new sign-in: the list read again, or a text saved. */
type SignedIn = () => unknown;

/** Signs in again, and says how it went. Cancelled, `options` come back with what they offer. */
export async function askToSignInAgain(options: Toast.Options, signedIn?: SignedIn) {
  try {
    await signInAgain();
  } catch (error) {
    const { title, message = title } = describeError(error);
    await showToast({ ...options, title: "You are still signed in as before", message });
    return;
  }
  await showToast({ style: Toast.Style.Success, title: "Signed in", message: "Try again" });
  await signedIn?.();
}

/** A failure, with a way to sign in again when that is what it takes. */
export function failed(error: unknown, signedIn?: SignedIn): Toast.Options {
  const options: Toast.Options = { style: Toast.Style.Failure, ...describeError(error) };
  if (lacksPermission(error))
    options.primaryAction = {
      title: "Sign In Again",
      onAction: () => void askToSignInAgain(options, signedIn),
    };
  return options;
}

/** A save that failed, with a way to keep its text: leaving the command or the form loses it. */
export function failedSave(
  error: unknown,
  written: readonly string[],
  signedIn?: SignedIn,
): Toast.Options {
  const options = failed(error, signedIn);
  options[options.primaryAction ? "secondaryAction" : "primaryAction"] = {
    title: "Copy Text",
    onAction: () => void Clipboard.copy(written.filter((t) => t.trim()).join("\n\n")),
  };
  return options;
}

/**
 * Reads again the list a form was opened from. `quiet` when a save may have happened: a failure to
 * read would replace the message that says so, and its way to keep the text.
 */
export type Reload = (how?: { quiet: boolean }) => void;
