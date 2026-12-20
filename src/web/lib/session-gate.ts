// Whether this browser is signed in, as far as the app knows: what needs a session isn't asked
// for while it isn't, so a signed-out page sends nothing to be refused and doesn't poll.
import { inviteTokenOf, shareTokenOf } from "@/shared/pages";
import { Unauthorized } from "@/web/lib/api-error";
import { authHint, clearMarker, marker } from "@/web/lib/auth-hint";
import { forgetCached } from "@/web/lib/offline-cache";
import { Store } from "@/web/lib/store";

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
  if (shareTokenOf(location.pathname) !== null || inviteTokenOf(location.pathname) !== null) return;
  // A page that says nothing is taken for one that asks for a token.
  if (authHint() !== "none" && marker() === undefined) {
    gate.signedOut();
    return;
  }
  gate.start(true);
  authState.set("in");
}

// What anyone may ask: these go whether or not this browser is signed in.
const OPEN_TO_ALL = new Set(["/api/session", "/api/health", "/api/auth/status", "/api/auth/setup"]);
const isOpenInvite = (path: string) =>
  path.startsWith("/api/invites/preview/") || /^\/api\/invites\/[^/]+\/accept$/.test(path);

export const throughGate = <T extends { status: number }>(
  path: string,
  request: () => Promise<T>,
) => (OPEN_TO_ALL.has(path) || isOpenInvite(path) ? request() : gate.send(request));
