import { TimedOut } from "@/shared/ui/helpers/api-error";

const BEAT_MS = 1_000;
/** Beats this far apart are a device that slept, or a page put aside, and not a busy one. */
const SLEPT_MS = 3_000;

/**
 * A signal that aborts after `ms`, with the `TimedOut` to throw; `clear` once it isn't needed. It
 * beats meanwhile, as how late it ends doesn't show a sleep that was over before its time.
 */
export function deadline(ms: number) {
  // Not AbortSignal.timeout: a timer the tests' clock can move.
  const controller = new AbortController();
  // The device's clock: the page's own may stop while it sleeps.
  let last = Date.now();
  let slept = false;
  const beat = () => {
    const now = Date.now();
    slept ||= now - last > SLEPT_MS;
    last = now;
  };
  const beats = setInterval(beat, BEAT_MS);
  const timer = setTimeout(() => {
    beat();
    clearInterval(beats);
    controller.abort(new TimedOut(slept));
  }, ms);
  return {
    signal: controller.signal,
    clear: () => {
      clearInterval(beats);
      clearTimeout(timer);
    },
  };
}
