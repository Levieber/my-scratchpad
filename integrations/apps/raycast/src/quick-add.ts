import type { LaunchProps } from "@raycast/api";

import { saveText } from "./helpers/save-text";

// Raycast arguments are a single line: the whole text becomes the title, as a quick capture.
export default ({ arguments: { text } }: LaunchProps<{ arguments: Arguments.QuickAdd }>) =>
  saveText(() => Promise.resolve(text.trim()), "Enter the note's text", "title");
