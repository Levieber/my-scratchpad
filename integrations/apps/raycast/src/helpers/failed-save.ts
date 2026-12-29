import { Clipboard, Toast } from "@raycast/api";

import { describeError } from "./api";

/** A save that failed, with a way to keep its text: leaving the command or the form loses it. */
export const failedSave = (error: unknown, ...written: string[]): Toast.Options => ({
  style: Toast.Style.Failure,
  ...describeError(error),
  primaryAction: {
    title: "Copy Text",
    onAction: () => void Clipboard.copy(written.filter((t) => t.trim()).join("\n\n")),
  },
});

/**
 * Reads again the list a form was opened from. `quiet` when a save may have happened: a failure to
 * read would replace the message that says so, and its way to keep the text.
 */
export type Reload = (how?: { quiet: boolean }) => void;
