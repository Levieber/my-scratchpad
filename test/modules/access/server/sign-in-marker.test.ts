// What the pages tell the app about signing in: whether a token is asked, and the readable marker
// cookie that goes beside the session's.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ownerSessionCookies, testServer, type TestServer } from "@test/support";

const TOKEN = "s3cret-token-for-tests";

const dir = mkdtempSync(join(tmpdir(), "pad-marker-"));
writeFileSync(join(dir, "index.html"), "<!doctype html><head><title>x</title></head><body></body>");

let server: TestServer;
let open: TestServer;
let bundled: TestServer;

beforeAll(async () => {
  server = await testServer({ token: TOKEN, prebuilt: dir });
  open = await testServer({ prebuilt: dir });
  bundled = await testServer({ token: TOKEN });
});
afterAll(async () => {
  await Promise.all([server.stop(), open.stop(), bundled.stop()]);
  rmSync(dir, { recursive: true, force: true });
});

const at = (s: TestServer, path: string, init: RequestInit = {}) =>
  fetch(new URL(path, s.url), init);

const signIn = async () => {
  const res = await ownerSessionCookies(server);
  const cookies = res.headers.getSetCookie();
  return { cookies, session: cookies.find((c) => c.startsWith("pad_session="))!.split(";")[0]! };
};

const marker = (cookies: string[]) => cookies.find((c) => c.startsWith("pad_signed_in="));
const cleared = (cookies: string[]) =>
  cookies
    .filter((c) => c.includes("Max-Age=0"))
    .map((c) => c.split("=")[0]!)
    .toSorted((a, b) => a.localeCompare(b));

describe("the auth hint in the page", () => {
  test("says whether a token is asked, on every page", async () => {
    for (const path of ["/", "/notes", "/settings", "/s/abc"]) {
      expect(await (await at(server, path)).text()).toContain(
        '<meta name="pad-auth" content="required">',
      );
      expect(await (await at(open, path)).text()).toContain(
        '<meta name="pad-auth" content="none">',
      );
    }
  });

  test("is in the page Bun bundles on demand too", async () => {
    expect(await (await at(bundled, "/notes")).text()).toContain(
      '<meta name="pad-auth" content="required">',
    );
  });

  test("is the same page whoever asks, with no session in it", async () => {
    const { session } = await signIn();
    const theirs = await at(server, "/notes", { headers: { cookie: session } });
    expect(await theirs.text()).toBe(await (await at(server, "/notes")).text());
  });
});

describe("the marker cookie", () => {
  test("is set with the session's, readable, with the same attributes", async () => {
    const { cookies } = await signIn();
    const session = cookies.find((c) => c.startsWith("pad_session="))!;
    expect(marker(cookies)!.replace(/pad_signed_in=[^;]*/, "")).toBe(
      session.replace(/pad_session=[^;]*/, "").replace("; HttpOnly", ""),
    );
    expect(marker(cookies)).toContain("SameSite=Strict");
  });

  test("is another for each sign-in, and tells nothing of the session's", async () => {
    const [one, two] = [await signIn(), await signIn()];
    const value = (cookie: string) => cookie.split(";")[0]!.split("=")[1]!;
    expect(value(marker(one.cookies)!)).toMatch(/^[\w-]{16}\.owner$/);
    expect(value(marker(one.cookies)!)).not.toBe(value(marker(two.cookies)!));
    expect(one.session).not.toContain(value(marker(one.cookies)!));
  });

  // A browser signed in before the marker named its account learns it without signing in again.
  test("is set again when the one sent doesn't name the account, and only then", async () => {
    const { session, cookies } = await signIn();
    const whole = marker(cookies)!.split(";")[0]!;
    const asked = async (cookie: string) =>
      (await at(server, "/api/notes", { headers: { cookie } })).headers.getSetCookie();
    const again = await asked(`${session}; ${whole.split(".")[0]!}`);
    expect(marker(again)!.split(";")[0]).toBe(whole);
    expect(await asked(`${session}; ${whole}`)).toEqual([]);
    expect(await asked(session)).toEqual([]);
  });

  test("goes with the session on sign out", async () => {
    const { session } = await signIn();
    const res = await at(server, "/api/session", {
      method: "DELETE",
      headers: { cookie: session, origin: server.url.origin },
    });
    expect(cleared(res.headers.getSetCookie())).toEqual(["pad_session", "pad_signed_in"]);
  });

  // A refusal can arrive after a later sign-in: a cookie cleared by name would be the new one.
  test("stays, as the session's does, when a cookie is refused", async () => {
    for (const path of ["/api/notes", "/api/session"]) {
      const res = await at(server, path, { headers: { cookie: "pad_session=revoked" } });
      expect(res.status).toBe(401);
      expect((await res.json()) as object).toMatchObject({ error: "unauthorized" });
      expect(res.headers.getSetCookie()).toEqual([]);
    }
  });

  test("is set by signing in, never by asking for a page", async () => {
    const { session } = await signIn();
    for (const s of [server, bundled])
      expect(
        (await at(s, "/notes", { headers: { cookie: session } })).headers.getSetCookie(),
      ).toEqual([]);
  });

  test("is left alone by a wrong bearer token, and by a request with no cookie", async () => {
    const { session } = await signIn();
    for (const headers of [{ authorization: "Bearer nope", cookie: session }, {}]) {
      const res = await at(server, "/api/notes", { headers });
      expect(res.status).toBe(401);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
  });
});
