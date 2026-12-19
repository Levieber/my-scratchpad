// The program this is, for what has to start it again or replace it.
import { realpathSync } from "node:fs";
import { basename } from "node:path";

/** Whether `pad` runs from source, where the program is Bun itself. */
export const runsFromSource = (exe = process.execPath) => /^bun(\.exe)?$/i.test(basename(exe));

const isSameFile = (a: string, b: string) => {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return false;
  }
};

/**
 * The command that starts this `pad`. Where the PATH finds this very program under another path (a
 * link, whose target changes with each version), that one: it is still there after an update.
 */
export const padCommand = (exe = process.execPath, found = Bun.which("pad")): string[] =>
  runsFromSource(exe) ? [exe, Bun.main] : [found !== null && isSameFile(found, exe) ? found : exe];
