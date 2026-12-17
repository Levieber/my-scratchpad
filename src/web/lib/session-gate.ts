// Whether this browser is signed in, as far as the app knows: what needs a session isn't asked
// for while it isn't, so a signed-out page neither sends it all to be refused nor keeps polling.
import { shareTokenOf } from "@/shared/pages";
import { Unauthorized } from "@/web/lib/api-error";
import { forgetCached } from "@/web/lib/offline-cache";

export class SessionGate {
  private open: Promise<boolean> | null = null;
  private signIns = 0;

  /** `ask` answers false only when the server says no; it rejects when it can't be reached. */
  constructor(private ask: () => Promise<boolean>) {}

  signedIn() {
    this.signIns++;
    this.open = Promise.resolve(true);
  }

  signedOut() {
    this.open = Promise.resolve(false);
  }

  /** Sends `request` if this browser may; a `401` shuts the gate until the next sign-in. */
  async send<T extends { status: number }>(request: () => Promise<T>): Promise<T> {
    // Unreachable says nothing about the session: the request goes, to be answered from the
    // cache, and the next one asks again.
    this.open ??= this.ask().catch(() => {
      this.open = null;
      return true;
    });
    if (!(await this.open)) throw new Unauthorized();
    const before = this.signIns;
    const res = await request();
    if (res.status !== 401) return res;
    // Refused as it was before a sign-in that has happened since: it goes again, signed in.
    if (before !== this.signIns) return this.send(request);
    this.signedOut();
    return res;
  }
}

// The list of devices, since it answers a server that asks for no token too: asking for the
// session there is a 404, which the browser reports as an error.
export const gate = new SessionGate(async () => {
  // A shared note's page is a visitor's: the layouts it borrows from the app ask for nothing that
  // takes a session, and the owner's cache is left alone when they read their own link.
  if (shareTokenOf(location.pathname) !== null) return false;
  const res = await fetch("/api/sessions");
  if (res.status !== 401) return true;
  // Signed out, expired or revoked: what this device kept to read offline goes too.
  void forgetCached();
  return false;
});

// What anyone may ask: these go whether or not this browser is signed in.
const OPEN_TO_ALL = new Set(["/api/session", "/api/health"]);

export const throughGate = <T extends { status: number }>(
  path: string,
  request: () => Promise<T>,
) => (OPEN_TO_ALL.has(path) ? request() : gate.send(request));
