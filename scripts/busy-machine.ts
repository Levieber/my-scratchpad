// Says when the computer is too busy for a time to mean anything: the same code can then take
// thirty times as long from one run to the next, which looks just like a slow change.
import { availableParallelism, loadavg } from "node:os";

/** What to tell whoever is measuring, given how many threads had work in the last minute; null when few did. */
export const busyWarning = (load: number, threads: number) =>
  load > threads / 4
    ? `This computer is busy (load ${load.toFixed(1)} on ${threads} threads), so these times say little. ` +
      "Counts and sizes still hold. Let it finish, wait a minute, and measure again."
    : null;

/** Warns before a measurement starts, as the measurement itself keeps the computer busy. */
export function warnIfBusy() {
  const warning = busyWarning(loadavg()[0]!, availableParallelism());
  if (warning) console.warn(warning);
}
