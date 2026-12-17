// Whether this browser is signed in, as far as the app knows: what needs a session isn't asked
// for while it isn't, so a signed-out page sends nothing to be refused and doesn't poll.
import { shareTokenOf } from "@/shared/pages";
import { Unauthorized } from "@/web/lib/api-error";
import { authHint, clearMarker, hasMarker } from "@/web/lib/auth-hint";
import { forgetCached } from "@/web/lib/offline-cache";
import { Store } from "@/web/lib/store";

export class SessionGate {
  private open: Promise<boolean> | null = null;
  private signIns = 0;
  private out = new Set<Promise<unknown>>();

  /**
   * `ask` answers false only when the server says no; it rejects when it can't be reached.
   * `changed` is told each time the gate learns whether it is open.
   */
  constructor(
    private ask: () => Promise<boolean>,
    private changed: (open: boolean) => void = () => {},
  ) {}

  /** Starts open or shut on what is already known, so nothing is asked. */
  start(open: boolean) {
    this.open = Promise.resolve(open);
  }

  signedIn() {
    this.signIns++;
    this.start(true);
    this.changed(true);
  }

  signedOut() {
    this.start(false);
    this.changed(false);
  }

  /** Whether requests may go, asking once if it isn't known. */
  check(): Promise<boolean> {
    if (this.open) return this.open;
    // Unreachable says nothing about the session: requests go, to be answered from the cache,
    // and the next one asks again.
    this.open = this.ask().then(
      (open) => {
        this.changed(open);
        return open;
      },
      () => {
        this.open = null;
        return true;
      },
    );
    return this.open;
  }

  /** Settles once nothing sent is still unanswered, or after `limit` milliseconds. */
  async drained(limit: number) {
    // Not `Promise.withResolvers`: a browser without it could then not sign in at all.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const over = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, limit);
    });
    await Promise.race([Promise.allSettled(this.out), over]);
    clearTimeout(timer);
  }

  /** Sends `request` if this browser may; a `401` shuts the gate until the next sign-in. */
  async send<T extends { status: number }>(request: () => Promise<T>): Promise<T> {
    if (!(await this.check())) throw new Unauthorized();
    const before = this.signIns;
    const sent = request();
    this.out.add(sent);
    let res: T;
    try {
      res = await sent;
    } finally {
      this.out.delete(sent);
    }
    if (res.status !== 401) return res;
    // Refused as it was before a sign-in that has happened since: it goes again, signed in.
    if (before !== this.signIns) return this.send(request);
    this.signedOut();
    return res;
  }
}

/** What the app shows: itself, the sign-in screen, or neither while the server is being asked. */
export const authState = new Store<"unknown" | "in" | "out">("unknown");

/** Signed out, expired or revoked: what this device kept to read offline goes too. */
function forget() {
  clearMarker();
  void forgetCached();
}

// The list of devices, since it answers a server that asks for no token too: asking for the
// session there is a 404, which the browser reports as an error.
export const gate = new SessionGate(
  async () => (await fetch("/api/sessions")).status !== 401,
  (open) => {
    if (!open) forget();
    authState.set(open ? "in" : "out");
  },
);

/**
 * Decides, before the first render, what the app starts as: from the page's hint and the marker
 * cookie, so nothing is asked. Only a page without the hint asks the server.
 */
export function startAuth() {
  // A shared note's page is a visitor's: the layouts it borrows from the app ask for nothing that
  // takes a session, and the owner's cache is left alone when they read their own link.
  if (shareTokenOf(location.pathname) !== null) {
    gate.start(false);
    return;
  }
  const hint = authHint();
  if (hint === undefined) {
    // An answer is told by the gate; unreachable is not one, and counts as signed in, so the app
    // shows what the cache has.
    void gate.check().then((open) => open && authState.set("in"));
    return;
  }
  if (hint !== "none" && !hasMarker()) {
    gate.signedOut();
    return;
  }
  gate.start(true);
  authState.set("in");
}

// What anyone may ask: these go whether or not this browser is signed in.
const OPEN_TO_ALL = new Set(["/api/session", "/api/health"]);

export const throughGate = <T extends { status: number }>(
  path: string,
  request: () => Promise<T>,
) => (OPEN_TO_ALL.has(path) ? request() : gate.send(request));
