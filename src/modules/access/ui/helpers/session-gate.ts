import { accountOf, authHint, clearMarker, marker } from "@/modules/access/ui/helpers/auth-hint";
import { forgetCached } from "@/modules/offline/ui/helpers/offline-cache";
// Whether this browser is signed in, as far as the app knows: what needs a session isn't asked
// for while it isn't, so a signed-out page sends nothing to be refused and doesn't poll.
import { inviteTokenOf, resetTokenOf, shareTokenOf } from "@/shared/domain/pages";
import { Unauthorized } from "@/shared/ui/helpers/api-error";
import { Store } from "@/shared/ui/helpers/store";

export class SessionGate {
  private open = false;

  /**
   * `changed` is told each time the gate opens or shuts. `mark` reads what this browser's sign-in
   * is known by, which any of its tabs may change.
   */
  constructor(
    private changed: (open: boolean) => void = () => {},
    private mark: () => string | undefined = () => undefined,
  ) {}

  /** Starts open or shut on what is already known, telling no one. */
  start(open: boolean) {
    this.open = open;
  }

  signedIn() {
    this.open = true;
    this.changed(true);
  }

  signedOut() {
    this.open = false;
    this.changed(false);
  }

  /** Sends `request` if this browser may; a `401` shuts the gate until the next sign-in. */
  async send<T extends { status: number }>(request: () => Promise<T>): Promise<T> {
    if (!this.open) throw new Unauthorized();
    const before = this.mark();
    const res = await request();
    if (res.status !== 401) return res;
    // Refused as it was before a sign-in that has happened since: it goes again, signed in.
    const now = this.mark();
    if (now !== undefined && now !== before) return this.send(request);
    // Already shut: nothing more to do.
    if (this.open) this.signedOut();
    return res;
  }
}

/** What the app shows: itself or the sign-in screen. */
export const authState = new Store<"in" | "out">("out");

/** Signed out, expired or revoked: what this device kept to read offline goes too. */
function forget() {
  clearMarker();
  void forgetCached();
}

export const gate = new SessionGate((open) => {
  if (!open) forget();
  authState.set(open ? "in" : "out");
}, marker);

/**
 * Decides, before the first render, what the app starts as: from the page's hint and the marker
 * cookie, so nothing is asked.
 */
export function startAuth() {
  // A shared note's page is a visitor's: the layouts it borrows from the app ask for nothing that
  // takes a session, and the owner's cache is left alone when they read their own link.
  if ([shareTokenOf, inviteTokenOf, resetTokenOf].some((of) => of(location) !== null)) return;
  opened = marker();
  // A page that says nothing is taken for one that asks for a token.
  if (authHint() !== "none" && marker() === undefined) {
    gate.signedOut();
    return;
  }
  gate.start(true);
  authState.set("in");
}

/** The sign-in this page was opened for, or the first one made in it; undefined before that. */
let opened: string | undefined;

const sameAccount = (a: string, b: string) =>
  a.split(".")[0] === b.split(".")[0] ||
  (accountOf(a) !== undefined && accountOf(a) === accountOf(b));

/** The account of what this page holds, which the browser may have left since (`startedOver`). */
export const pageAccount = () => accountOf(opened);

/**
 * Whether this browser signs in another account by now than the page holds the notes of, which any
 * tab may do. The page then starts over: leaving puts what was typed in the outbox of the account
 * that typed it.
 */
export function startedOver() {
  const now = marker();
  if (now === undefined) return false;
  if (opened !== undefined && !sameAccount(opened, now)) {
    location.reload();
    return true;
  }
  opened = now;
  return false;
}

// What anyone may ask: these go whether or not this browser is signed in.
const OPEN_TO_ALL = new Set([
  "/api/session",
  "/api/health",
  "/api/auth/status",
  "/api/auth/setup",
  "/api/invites/preview",
  "/api/invites/accept",
  "/api/password-resets/preview",
  "/api/password-resets/accept",
]);

export const throughGate = <T extends { status: number }>(
  path: string,
  request: () => Promise<T>,
) =>
  OPEN_TO_ALL.has(path.split("?")[0]!)
    ? request()
    : gate.send(() => {
        if (startedOver()) throw new Unauthorized();
        return request();
      });
