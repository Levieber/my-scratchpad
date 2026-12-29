// Says when the computer is too busy for a time to mean anything: the same code can then take many
// times as long from one run to the next, which looks just like a slow change.
//
// It looks at how much of the processor is in use at that moment. The load average lags by a minute
// and Windows has none, and timing a small calculation misses most of what runs, as it finds a free
// thread. From a virtual machine such as WSL, what runs outside it can't be seen.
import { cpus } from "node:os";

/** The share of the processor in use above which times aren't to be trusted: two threads of twelve. */
const QUIET = 0.15;

/** What to tell whoever is measuring, given the share of the processor in use; null when it is quiet. */
export const busyWarning = (used: number) =>
  used > QUIET
    ? `This computer is busy (${Math.round(used * 100)}% of its processor is in use), so these times say little. ` +
      "Counts and sizes still hold. Let it finish, and measure again."
    : null;

/** How long the processor has worked and rested since it started, over all its threads. */
function spent() {
  const times = cpus().map((cpu) => cpu.times);
  const idle = times.reduce((sum, t) => sum + t.idle, 0);
  const all = times.reduce((sum, t) => sum + t.user + t.nice + t.sys + t.idle + t.irq, 0);
  return { idle, all };
}

/** Warns before a measurement starts, as the measurement itself keeps the computer busy. */
export async function warnIfBusy() {
  const before = spent();
  await Bun.sleep(300);
  const after = spent();
  const warning = busyWarning(1 - (after.idle - before.idle) / (after.all - before.all));
  if (warning) console.warn(warning);
}
