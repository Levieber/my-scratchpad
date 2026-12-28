// The Chrome that pictures and clips are taken with: the system's, or CHROME (no download).
import { type Browser, chromium } from "playwright-core";

import { findChrome } from "./chrome";

/**
 * Chrome as a picture or a clip asks for it, opened when the first one does. Whether scrollbars are
 * drawn is settled when Chrome starts, so those that show them have a Chrome of their own.
 */
export function captureBrowsers() {
  const executablePath = findChrome();
  if (!executablePath) throw new Error("No Chrome found: install one, or set CHROME to its path.");
  const opened = new Map<boolean, Promise<Browser>>();
  return {
    browser(scrollbars = false): Promise<Browser> {
      const open =
        opened.get(scrollbars) ??
        chromium.launch({
          executablePath,
          ...(scrollbars && { ignoreDefaultArgs: ["--hide-scrollbars"] }),
        });
      opened.set(scrollbars, open);
      return open;
    },
    async close() {
      await Promise.all([...opened.values()].map(async (open) => (await open).close()));
    },
  };
}
