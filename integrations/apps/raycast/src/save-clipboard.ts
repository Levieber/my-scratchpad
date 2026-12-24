import { Clipboard } from "@raycast/api";

import { saveText } from "./save-text";

export default () => saveText(() => Clipboard.readText(), "No text in the clipboard");
