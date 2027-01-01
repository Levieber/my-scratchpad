/**
 * Lets pending microtasks and the 0 ms timers they schedule (such as `askAgain`, `notifyManager`,
 * or a zero-delay retry) run in order. A single `Bun.sleep(ms)` starts its timer before those
 * microtasks queue theirs, so a stall on a busy runner lets the sleep finish first.
 */
export async function settled(turns = 2) {
  for (let i = 0; i < turns; i++) {
    await Bun.sleep(0);
    await new Promise<void>((resolve) => {
      setTimeout(resolve);
    });
  }
}
