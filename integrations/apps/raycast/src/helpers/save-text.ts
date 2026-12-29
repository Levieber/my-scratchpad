import { showHUD, showToast, Toast } from "@raycast/api";

import { createNote, describeError, lacksPermission, signInAgain } from "./api";
import { failedWith } from "./failures";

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
  await save(text, as);
}

async function save(text: string, as: "title" | "body", signedInAgain = false) {
  // Without a screen nothing else says that it is under way, and pressing again makes a second note.
  const toast = await showToast({ style: Toast.Style.Animated, title: "Creating note…" });
  try {
    const note = await createNote({ [as]: text });
    await toast.hide();
    await showHUD(`Note created: ${note.title}`);
  } catch (error) {
    // Another toast, not this one changed: over a closed window that shows no message and no action.
    await toast.hide();
    await showToast(failedWith(error, text));
    if (signedInAgain || !lacksPermission(error)) return;
    // Now, not from an action: Raycast closes the sign-in screen of a command that has ended. The
    // refusal saved nothing, so saving again makes one note.
    try {
      await signInAgain();
    } catch (refused) {
      await showToast(failedWith(refused, text));
      return;
    }
    await save(text, as, true);
  }
}
