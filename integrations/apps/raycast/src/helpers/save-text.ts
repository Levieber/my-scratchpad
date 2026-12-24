import { showHUD, showToast, Toast } from "@raycast/api";

import { createNote, describeError } from "./api";

/** Makes a note of a text from outside Raycast: its title is the first line, as the server says. */
export async function saveText(read: () => Promise<string | undefined>, nothing: string) {
  try {
    const body = await read();
    if (!body?.trim()) {
      await showToast({ style: Toast.Style.Failure, title: nothing });
      return;
    }
    const note = await createNote({ body });
    await showHUD(`Note created: ${note.title}`);
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, ...describeError(error) });
  }
}
