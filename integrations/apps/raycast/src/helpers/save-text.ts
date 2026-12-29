import { showHUD, showToast, Toast } from "@raycast/api";

import { createNote, describeError } from "./api";
import { failedSave } from "./failed-save";

/**
 * Makes a note of a text, for a command without a screen. As its `body`, its first line is the
 * title, as the server says.
 */
export async function saveText(
  read: () => Promise<string | undefined>,
  nothing: string,
  as: "title" | "body" = "body",
) {
  let text: string | undefined;
  try {
    text = await read();
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, ...describeError(error) });
    return;
  }
  // The server refuses an empty note (emptyNote): say so before asking it.
  if (!text?.trim()) {
    await showToast({ style: Toast.Style.Failure, title: nothing });
    return;
  }
  try {
    const note = await createNote({ [as]: text });
    await showHUD(`Note created: ${note.title}`);
  } catch (error) {
    await showToast(failedSave(error, text));
  }
}
