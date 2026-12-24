// What one tab of this browser tells the others. The rest of the app knows only these two
// functions, so what carries the message can change here alone. TanStack Query's broadcast plugin
// is no carrier for it: it mirrors cache entries between tabs, not messages.
const SIGNED_IN = "pad-signed-in";

/** Tells the other tabs this browser signed in. Never the token: the cookie is theirs already. */
export function announceSignIn() {
  const channel = new BroadcastChannel(SIGNED_IN);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a BroadcastChannel has no target origin: it never leaves this one
  channel.postMessage(null);
  channel.close();
}

/** Calls `heard` when another tab signs in; answers how to stop listening. */
export function onSignInElsewhere(heard: () => void) {
  const channel = new BroadcastChannel(SIGNED_IN);
  channel.addEventListener("message", heard);
  return () => channel.close();
}
