import type { EditorMode } from "@/modules/editor/ui/helpers/editor-session";
// How this device likes the editor: the mode an existing note opens in, and the Write view's font.
// Per-device conveniences, like the sidebar's width: storage failing (private mode) means the default.
import { currencyCodes } from "@/modules/properties/domain/properties";
import { Store } from "@/shared/ui/helpers/store";

const MODE_KEY = "pad-editor-mode";
const FONT_KEY = "pad-editor-font";

export type EditorFont = "mono" | "sans";

const read = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return allowed.find((a) => a === v) ?? fallback;
  } catch {
    return fallback;
  }
};

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

/** Existing notes open in Read until the person picks Write; then in what they picked last. */
export const editorModes = {
  initial: () => read<EditorMode>(MODE_KEY, ["read", "write"], "read"),
  chosen: (mode: EditorMode) => write(MODE_KEY, mode),
};

export const editorFont = new Store<EditorFont>(read(FONT_KEY, ["mono", "sans"], "mono"));
editorFont.subscribe(() => write(FONT_KEY, editorFont.get()));

const CURRENCY_KEY = "pad-last-currency";

/** The currency a new money property starts in: the one used last on this device. */
export const lastCurrency = (): string => read(CURRENCY_KEY, currencyCodes, "usd");

export const rememberCurrency = (code: string) => write(CURRENCY_KEY, code);
