import { Clipboard, LaunchProps, showHUD, showToast, Toast } from "@raycast/api";

import { createNote, describeError } from "./helpers/api";

// Raycast arguments are a single line: the whole text becomes the title, as a quick capture.
export default async function Command(props: LaunchProps<{ arguments: Arguments.QuickAdd }>) {
  const text = props.arguments.text.trim();
  // The server refuses an empty note (emptyNote): say so before asking it.
  if (!text) {
    await showToast({ style: Toast.Style.Failure, title: "Enter the note's text" });
    return;
  }
  try {
    const note = await createNote({ title: text });
    await showHUD(`Note created: ${note.title}`);
  } catch (error) {
    // The text lives only in the argument, gone once the command ends: offer to keep it.
    await showToast({
      style: Toast.Style.Failure,
      ...describeError(error),
      primaryAction: { title: "Copy Text", onAction: () => void Clipboard.copy(text) },
    });
  }
}
