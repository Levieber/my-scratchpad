import { getSelectedText } from "@raycast/api";

import { saveText } from "./helpers/save-text";

// Raycast throws when nothing is selected, or when the app in front doesn't tell. The clipboard is
// a command of its own rather than a fallback: it may hold a password.
export default () => saveText(() => getSelectedText().catch(() => ""), "No text selected");
