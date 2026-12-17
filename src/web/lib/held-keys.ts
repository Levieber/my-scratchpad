// Base UI mounts a menu, then moves focus into it on the next animation frame (floating-ui's
// enqueueFocus). A key pressed in between lands on the trigger: Enter then ArrowDown at once moves
// nothing, and an arrow after opening a submenu moves in the parent menu instead. A fast keyboard
// or a screen reader hits that, not only a test. So from the moment a menu opens (or is clicked: it
// opens a frame later) until focus has gone somewhere, keys are held, then replayed in order where
// focus landed.

/**
 * How long focus has to move before the keys go back to where they were. Time alone doesn't say it
 * never will: it moves on a frame, and a busy machine runs timers while frames stall, so frames are
 * waited for too.
 */
const GIVE_UP_MS = 1_000;

type Key = { type: string; init: KeyboardEventInit };

const held: Key[] = [];
// A key whose keydown was held has its keyup held too; one pressed before (the Space that
// opened the menu on its keyup) keeps going where it was going.
const down = new Set<string>();
const replayed = new WeakSet<Event>();
let waiting = false;
let draining = false;
let giveUp: ReturnType<typeof setTimeout> | undefined;
let lastFrame = 0;

function cancelGiveUp() {
  clearTimeout(giveUp);
  cancelAnimationFrame(lastFrame);
}

const initOf = (e: KeyboardEvent): KeyboardEventInit => ({
  key: e.key,
  code: e.code,
  location: e.location,
  repeat: e.repeat,
  shiftKey: e.shiftKey,
  altKey: e.altKey,
  ctrlKey: e.ctrlKey,
  metaKey: e.metaKey,
  bubbles: true,
  cancelable: true,
  composed: true,
});

function hold(e: KeyboardEvent) {
  if (replayed.has(e) || (!waiting && !held.length)) return;
  // Tab's move is the browser's own, which a replayed key can't make: it goes now, and the
  // menu closes as focus leaves it.
  if (e.key === "Tab") return;
  if (e.type === "keyup" && !down.delete(e.key)) return;
  if (e.type === "keydown") down.add(e.key);
  e.preventDefault();
  e.stopImmediatePropagation();
  held.push({ type: e.type, init: initOf(e) });
}

function focusMoved() {
  if (!waiting) return;
  waiting = false;
  cancelGiveUp();
  // Not inside the focusin itself: the menu handles that focus first (its highlighted item), and
  // a key replayed before then is ignored.
  setTimeout(() => void drain());
}

/** One key at a time, each after React has drawn what the one before did. */
async function drain() {
  if (draining) return;
  draining = true;
  // `waiting` is set again by a replayed key that opens a submenu: the rest wait for its focus.
  for (let next = held.shift(); next; next = waiting ? undefined : held.shift()) {
    const event = new KeyboardEvent(next.type, next.init);
    replayed.add(event);
    (document.activeElement ?? document.body).dispatchEvent(event);
    await new Promise<void>((resolve) => {
      setTimeout(resolve);
    });
  }
  draining = false;
  if (!waiting && !held.length) down.clear();
}

let listening = false;

/** Holds the keys pressed from now until focus moves, then replays them where it went. */
export function holdKeysUntilFocusMoves() {
  if (!listening) {
    listening = true;
    document.addEventListener("keydown", hold, true);
    document.addEventListener("keyup", hold, true);
    document.addEventListener("focusin", focusMoved, true);
  }
  waiting = true;
  cancelGiveUp();
  // Two frames: the one the menu moves focus on, asked for before these, and one to spare.
  giveUp = setTimeout(() => {
    lastFrame = requestAnimationFrame(() => {
      lastFrame = requestAnimationFrame(focusMoved);
    });
  }, GIVE_UP_MS);
}
