import { Clipboard } from "@raycast/api";

import { saveText } from "./helpers/save-text";

export default () => saveText(() => Clipboard.readText(), "No text in the clipboard");
