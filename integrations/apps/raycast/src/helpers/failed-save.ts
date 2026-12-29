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
