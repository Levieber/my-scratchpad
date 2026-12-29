// The Raycast extension's requests, against a real server: how it signs in (as Raycast, the
// person's writes as `human`), what it sends (If-Match on writes), and how it keeps a sign-in
// alive. Raycast's own overlay is stood in for by the person approving through the API, as the
// consent screen does; everything after the approval is the extension's code.
import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";

import { holdsManifest, manifest } from "@integrations/apps/raycast/manifest";
import {
  ago,
  askedScopes,
  type Auth,
  CLIENT_NAME,
  connect,
  connectWords,
  createApi,
  dateTime,
  DEFAULT_URL,
  describeError,
  isBoard,
  isUnconfirmed,
  lacksPermission,
  PAGE_SIZE,
  pageOf,
  ScratchpadError,
  SCOPES,
  serverUrl,
} from "@integrations/apps/raycast/src/helpers/client";
import { ownerSessionCookies, ROOT, testServer, type TestServer } from "@test/support";

import { discover, exchangeCode, register, renewHeld } from "@/client/oauth";
import { HINTS, type StoredOAuth } from "@/modules/access/domain/oauth";

const REDIRECT = "raycast://oauth?package_name=Extension";
const VERIFIER = "v".repeat(64);
const CHALLENGE = new Bun.CryptoHasher("sha256").update(VERIFIER).digest("base64url");

let server: TestServer;
let url: string;
let cookie: string;

/** A request as the signed-in person's browser makes it, on the server's own pages. */
const asPerson = (path: string, init: { method?: string; body?: unknown } = {}) =>
  fetch(new URL(path, server.url), {
    method: init.method ?? "GET",
    headers: { cookie, origin: server.url.origin, "content-type": "application/json" },
    ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
  });

beforeAll(async () => {
  server = await testServer({ token: "raycast-test-token" });
  url = serverUrl(`${server.url.origin}/`);
  const res = await ownerSessionCookies(server);
  cookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
  // What the person does once, in Account & access › Connected apps.
  expect(
    (await asPerson("/api/oauth/redirects", { method: "POST", body: { redirect_uri: REDIRECT } }))
      .status,
  ).toBe(201);
});
afterAll(() => server.stop());

/** The authorization request as api.ts asks Raycast to send it. */
const authorization = (clientId: string, scopes: readonly string[]) => ({
  response_type: "code",
  client_id: clientId,
  redirect_uri: REDIRECT,
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  state: "raycast",
  scope: scopes.join(" "),
  [HINTS.author]: "human",
});

/** api.ts's sign-in, with the person approving what the consent screen shows them. */
const signInWith = (scopes?: readonly string[], at?: string) => async (): Promise<StoredOAuth> => {
  const endpoints = await discover(at ?? url);
  const clientId = await register(endpoints, REDIRECT, CLIENT_NAME);
  const asked = authorization(clientId, scopes ?? askedScopes(endpoints));
  const shown = await asPerson(`/api/oauth/authorization?${new URLSearchParams(asked)}`);
  expect(shown.status).toBe(200);
  // The consent screen starts from what the app asked: `pad_author=human` chooses You.
  const { as_human } = (await shown.json()) as { as_human: boolean };
  expect(as_human).toBe(true);
  const approved = await asPerson("/api/oauth/authorization", {
    method: "POST",
    body: { ...asked, as: "human", decision: "allow" },
  });
  const back = new URL(((await approved.json()) as { redirect_to: string }).redirect_to);
  return exchangeCode(endpoints, {
    clientId,
    code: back.searchParams.get("code")!,
    redirectUri: REDIRECT,
    verifier: VERIFIER,
  });
};

/** Raycast's storage as one process sees it, counting what the extension asks of it. */
function memoryAuth(signIn: () => Promise<StoredOAuth>) {
  let kept: StoredOAuth | undefined;
  let queue = Promise.resolve();
  const counts = { signIns: 0, writes: 0 };
  const auth: Auth = {
    withLock: <A>(run: () => Promise<A>) => {
      const turn = queue.then(run);
      queue = turn.then(
        () => undefined,
        () => undefined,
      );
      return turn;
    },
    read: () => Promise.resolve(kept),
    write: (next) => {
      counts.writes++;
      kept = next;
      return Promise.resolve();
    },
    clear: () => {
      kept = undefined;
      return Promise.resolve();
    },
    signIn: () => {
      counts.signIns++;
      return signIn();
    },
  };
  return { auth, counts, kept: () => kept, set: (next: StoredOAuth) => (kept = next) };
}

const signedIn = (scopes?: readonly string[], at = url) => {
  const storage = memoryAuth(signInWith(scopes, at));
  const connection = connect(at, storage.auth);
  return { storage, connection, api: createApi(connection) };
};

const refused = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ScratchpadError);
  return error as ScratchpadError;
};

describe("signing in", () => {
  test("it signs in on its first request, and what it writes is the person's, through raycast", async () => {
    const { api, storage } = signedIn();
    const note = await api.createNote({ title: "From Raycast", body: "hi" });
    expect([note.author, note.client, note.caller]).toEqual(["human", "raycast", null]);
    expect(storage.counts.signIns).toBe(1);
    expect(server.logs.at(-1)?.annotations).toMatchObject({ client: "raycast" });

    await api.listNotes("");
    expect(storage.counts.signIns).toBe(1);
  });

  // Search Notes asks for its notes and its pins together on launch: Raycast shows one consent
  // overlay at a time, so a second sign-in would cancel the first and fail the list.
  test("requests made together before any sign-in share one sign-in", async () => {
    const { api, storage } = signedIn();
    await Promise.all([api.listNotes(""), api.listPins(), api.listTags()]);
    expect(storage.counts.signIns).toBe(1);
  });

  test("a sign-in asks for no more than the commands use", async () => {
    const endpoints = await discover(url);
    const clientId = await register(endpoints, REDIRECT, CLIENT_NAME);
    const shown = await asPerson(
      `/api/oauth/authorization?${new URLSearchParams(authorization(clientId, SCOPES))}`,
    );
    const { scopes } = (await shown.json()) as { scopes: string[] };
    expect(scopes.toSorted()).toEqual([...SCOPES].toSorted());
  });

  test("an address the person hasn't trusted is refused on the consent screen, naming where to trust it", async () => {
    const endpoints = await discover(url);
    const other = "raycast://oauth?package_name=Other";
    const clientId = await register(endpoints, other, CLIENT_NAME);
    const shown = await asPerson(
      `/api/oauth/authorization?${new URLSearchParams({ ...authorization(clientId, SCOPES), redirect_uri: other })}`,
    );
    expect(shown.status).toBe(400);
    expect(((await shown.json()) as { message: string }).message).toContain("Connected apps");
  });

  test("where nobody can approve (the widget), a missing sign-in is the refusal it gives", async () => {
    const storage = memoryAuth(() =>
      Promise.reject(new ScratchpadError("unauthorized", "Open Search Notes to sign in", 401)),
    );
    const error = await refused(createApi(connect(url, storage.auth)).listNotes(""));
    expect(describeError(error)).toEqual({
      title: "Signed out",
      message: "Open Search Notes to sign in",
    });
  });
});

describe("with every scope it asks for, every command works", () => {
  test("search, create, edit, rename links, pin, share, delete with undo, views and tags", async () => {
    const { api } = signedIn();
    const target = await api.createNote({ title: "Target", tags: ["raycast"] });
    const linking = await api.createNote({ title: "Linking", body: "see [[Target]]" });

    expect((await api.listNotes("#raycast")).map((n) => n.id)).toEqual([target.id]);
    expect((await api.getNote(linking.id)).body).toBe("see [[Target]]");

    const renamed = await api.updateNote(target, { title: "Renamed" });
    expect((await api.previewLinkRename(target.id, "Target")).map((n) => n.id)).toEqual([
      linking.id,
    ]);
    await api.renameLinks(renamed, "Target");
    expect((await api.getNote(linking.id)).body).toBe("see [[Renamed]]");

    await api.pinNote(renamed.id);
    expect((await api.listPins()).map((n) => n.id)).toEqual([renamed.id]);
    await api.unpinNote(renamed.id);

    const { share, text_hidden } = await api.shareNote(renamed.id);
    expect(share.url).toContain("/s#");
    expect(text_hidden).toEqual([]);
    await api.unshareNote(renamed.id);

    await api.deleteNote(await api.getNote(linking.id));
    await api.restoreNote(linking.id);
    expect((await api.getNote(linking.id)).title).toBe("Linking");

    expect(Array.isArray(await api.listViews())).toBe(true);
    expect((await api.listTags()).map((t) => t.tag)).toContain("raycast");
    expect(api.noteUrl(renamed.id)).toBe(`${url}/notes/${renamed.id}`);
  });

  test("a list goes on past its first page, each note once, and says when there is no more", async () => {
    const { api } = signedIn();
    const ids: string[] = [];
    for (let n = 0; n <= PAGE_SIZE; n++)
      ids.push((await api.createNote({ title: `Paged ${n}`, tags: ["paged"] })).id);

    const first = pageOf(await api.listNotes("#paged"));
    const second = pageOf(await api.listNotes("#paged", PAGE_SIZE, PAGE_SIZE));
    expect([first.data.length, first.hasMore, second.data.length, second.hasMore]).toEqual([
      PAGE_SIZE,
      true,
      1,
      false,
    ]);
    expect(new Set([...first.data, ...second.data].map((n) => n.id))).toEqual(new Set(ids));
  });

  test("appending adds to the note as it is now, even when the list shows an older one", async () => {
    const { api } = signedIn();
    const seen = await api.createNote({ title: "Log", body: "one" });
    await api.updateNote(seen, { body: "one\ntwo" });
    expect((await api.appendNote(seen.id, "three")).body).toMatch(/^one\ntwo\n+three$/);
  });

  test("a note made from a template takes its text and the person's day, and a title if given", async () => {
    const { api } = signedIn();
    const made = await api.createNote({
      title: "Daily {{date}}",
      body: "Plan for {{title}}",
      tags: ["kind:template", "daily"],
    });
    const template = (await api.listTemplates()).find((t) => t.id === made.id)!;
    expect(template.body).toBe("Plan for {{title}}");

    // Still the 1st where the person is, though the 2nd in UTC.
    const now = "2026-03-01T23:30:00-03:00";
    const note = await api.createNote({ template: template.id, now });
    expect([note.title, note.body, note.tags]).toEqual([
      "Daily 2026-03-01",
      "Plan for Daily 2026-03-01",
      ["daily"],
    ]);
    expect((await api.createNote({ template: template.id, now, title: "Mine" })).title).toBe(
      "Mine",
    );
  });

  test("a text saved on its own is titled by its first line", async () => {
    const { api } = signedIn();
    expect((await api.createNote({ body: "Call Ana\nabout the trip" })).title).toBe("Call Ana");
  });

  test("a note's history lists its versions, the latest first, and opens each one's text", async () => {
    const { api } = signedIn();
    // Two authors, so their saves aren't one version.
    const note = (await (
      await fetch(new URL("/api/notes", server.url), {
        method: "POST",
        headers: {
          authorization: "Bearer raycast-test-token",
          "content-type": "application/json",
          "x-pad-author": "codex",
        },
        body: JSON.stringify({ title: "Versions", body: "before" }),
      })
    ).json()) as { id: string };
    await api.updateNote(await api.getNote(note.id), { body: "after" });

    const revisions = await api.listRevisions(note.id);
    const bodies = await Promise.all(revisions.map((r) => api.getRevision(note.id, r.id)));
    expect(bodies.map((r) => r.body)).toEqual(["after", "before"]);
    expect(await api.listRevisions(note.id, 1)).toEqual([]);
    expect(api.trashUrl()).toBe(`${url}/trash`);
  });

  test("a write sends the version it read: one made since is refused, not overwritten", async () => {
    const { api } = signedIn();
    const seen = await api.createNote({ title: "Seen" });
    await api.updateNote(seen, { body: "changed elsewhere" });

    const error = await refused(api.updateNote(seen, { body: "mine" }));
    expect([error.status, error.code]).toEqual([412, "noteChanged"]);
    expect(describeError(error).title).toBe("The note changed since you opened it");
    expect((await api.getNote(seen.id)).body).toBe("changed elsewhere");
  });
});

test("with read-only access, a write is refused naming the scope it lacks, and nothing is retried", async () => {
  const { api, storage } = signedIn(["notes:read:self", "views:read:self"]);
  expect(Array.isArray(await api.listNotes(""))).toBe(true);

  const error = await refused(api.createNote({ title: "Not allowed" }));
  expect([error.status, error.code]).toEqual([403, "forbidden"]);
  expect(lacksPermission(error)).toBe(true);
  expect(describeError(error).title).toBe("Your sign-in lacks a permission");
  expect(describeError(error).message).toStartWith("Sign in again to add it");
  expect(error.message).toContain("notes:write:self");
  expect(storage.counts.signIns).toBe(1);
});

describe("when the answer is lost after the server saved", () => {
  const lost: Record<string, (res: ServerResponse) => void> = {
    "it never comes": () => {},
    "it stops half way": (res) => void res.writeHead(201).write('{"id":'),
    "the connection drops": (res) => void res.destroy(),
    "a proxy answers for the server": (res) => void res.writeHead(502).end("<h1>Bad gateway</h1>"),
    "a proxy answers in JSON": (res) => void res.writeHead(504).end('{"error":"Gateway Timeout"}'),
    "a network's own page answers": (res) => void res.writeHead(200).end("<h1>Sign in</h1>"),
  };

  /** Requests through a proxy that passes each on to the server, and then loses its answer. */
  const losing = async (lose: (res: ServerResponse) => void, loses = (_method: string) => true) => {
    const { api, storage } = signedIn();
    // The sign-in is made before, straight at the server.
    const note = await api.createNote({ title: "Kept", body: "one" });
    const passed = Promise.withResolvers<number>();
    const pass = async (req: IncomingMessage, res: ServerResponse) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const answer = await fetch(`${url}${req.url}`, {
        method: req.method!,
        headers: {
          authorization: req.headers.authorization!,
          "content-type": "application/json",
        },
        ...(chunks.length > 0 && { body: Buffer.concat(chunks) }),
      });
      passed.resolve(answer.status);
      if (loses(req.method!)) lose(res);
      else res.writeHead(answer.status).end(await answer.text());
    };
    const proxy = createServer((req, res) => void pass(req, res));
    await new Promise<void>((ready) => {
      proxy.listen(0, "127.0.0.1", ready);
    });
    const { port } = proxy.address() as AddressInfo;
    const through = createApi(
      connect(`http://127.0.0.1:${port}`, storage.auth, { silenceMs: 500 }),
    );
    return {
      api,
      through,
      note,
      passed: passed.promise,
      [Symbol.dispose]: () => {
        proxy.close();
        proxy.closeAllConnections();
      },
    };
  };

  const message = "Look before you try again: no answer came";

  for (const [how, lose] of Object.entries(lost)) {
    test(`${how}: a create says that the note may have been saved, and it was`, async () => {
      using way = await losing(lose);
      const title = `Lost: ${how}`;
      const error = await refused(way.through.createNote({ title, tags: ["lost"] }));
      expect(describeError(error)).toEqual({ title: "The note may have been saved", message });
      expect(await way.passed).toBe(201);
      const saved = (await way.api.listNotes("#lost")).filter((n) => n.title === title);
      expect(saved).toHaveLength(1);
    });

    test(`${how}: an append says that the text may have been appended, and it was`, async () => {
      using way = await losing(lose);
      const error = await refused(way.through.appendNote(way.note.id, "two"));
      expect(describeError(error)).toEqual({ title: "The text may have been appended", message });
      expect(await way.passed).toBe(200);
      expect((await way.api.getNote(way.note.id)).body).toMatch(/^one\n+two$/);
    });
  }

  test("an edit whose answer is lost is read again: it was saved, and goes on as saved", async () => {
    using way = await losing(
      () => {},
      (method) => method === "PATCH",
    );
    const patch = { title: "Renamed", body: "two", tags: ["b", "a"] };
    const saved = await way.through.updateNote(way.note, patch);
    expect(saved).toEqual(await way.api.getNote(way.note.id));
    expect([saved.title, saved.body]).toEqual(["Renamed", "two"]);
  });

  test("an edit that clears the title was saved too, under the title the server gives it", async () => {
    using way = await losing(
      () => {},
      (method) => method === "PATCH",
    );
    const saved = await way.through.updateNote(way.note, { title: "", body: "# Shopping\nmilk" });
    expect(saved.title).toBe("Shopping");
  });

  test("an edit nobody could read again is saved by the next try, not refused over itself", async () => {
    using way = await losing(() => {});
    const error = await refused(way.through.updateNote(way.note, { body: "two" }));
    expect(isUnconfirmed(error)).toBe(true);
    expect((await way.api.updateNote(way.note, { body: "two" })).body).toBe("two");
    // Something else in the note is another's edit, still refused.
    expect((await refused(way.api.updateNote(way.note, { body: "three" }))).status).toBe(412);
  });

  test("another write says so too, and a read only says that the server didn't answer", async () => {
    using way = await losing(() => {});
    const pin = await refused(way.through.pinNote(way.note.id));
    expect(describeError(pin)).toEqual({ title: "The change may have been made", message });

    const read = describeError(await refused(way.through.getNote(way.note.id)));
    expect(read.title).toBe("Server unavailable");
    expect(read.message).toContain("didn't answer in time");
  });
});

test("a server that isn't running can't have saved anything, so nothing says that it may have", async () => {
  const { api, storage } = signedIn();
  await api.listNotes("");
  const down = createApi(connect(url, storage.auth));
  // As each runtime says it, Raycast's being Node: a closed port itself is silent on some systems.
  const node = (cause: object) => new TypeError("fetch failed", { cause });
  const told = async (error: Error) => {
    using _ = spyOn(globalThis, "fetch").mockRejectedValue(error);
    return describeError(await refused(down.createNote({ title: "Unsent" }))).title;
  };
  for (const never of [
    node({ code: "ECONNREFUSED" }),
    node({ code: "UND_ERR_CONNECT_TIMEOUT" }),
    node({ code: "EHOSTUNREACH", syscall: "connect" }),
    node({ code: "ENETUNREACH", errors: [{ syscall: "connect" }, { syscall: "connect" }] }),
    node({ code: "DEPTH_ZERO_SELF_SIGNED_CERT" }),
    node({ code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" }),
    Object.assign(new TypeError("Unable to connect"), { code: "ECONNREFUSED" }),
  ])
    expect(await told(never)).toBe("Server unavailable");
  // The network went away after the note was sent.
  expect(await told(node({ code: "EHOSTUNREACH", syscall: "read" }))).toBe(
    "The note may have been saved",
  );
});

test("an answer that is slow but goes on is waited for, however long it takes whole", async () => {
  const { api, storage } = signedIn();
  await api.listNotes("");
  const pieces = ['[{"title"', ":", '"é', '"', "}", "]"];
  using slow = Bun.serve({
    port: 0,
    fetch: () => {
      const left = [...pieces];
      return new Response(
        new ReadableStream({
          async pull(body) {
            await Bun.sleep(150);
            const piece = left.shift();
            if (piece === undefined) body.close();
            else body.enqueue(new TextEncoder().encode(piece));
          },
        }),
      );
    },
  });
  const through = createApi(connect(slow.url.origin, storage.auth, { silenceMs: 600 }));
  expect(await through.listNotes("")).toMatchObject([{ title: "é" }]);
});

test("a long text has time to go up on a slow connection", async () => {
  const { api, storage } = signedIn();
  await api.listNotes("");
  using slow = Bun.serve({
    port: 0,
    fetch: async () => {
      await Bun.sleep(600);
      return Response.json({ title: "Long" });
    },
  });
  const through = createApi(connect(slow.url.origin, storage.auth, { silenceMs: 200 }));
  expect((await through.createNote({ body: "x".repeat(100_000) })).title).toBe("Long");
  expect(isUnconfirmed(await refused(through.createNote({ body: "x" })))).toBe(true);
});

test("a write the server itself refuses or fails is told in its words, not as one that may be done", async () => {
  const { api, storage } = signedIn();
  await api.listNotes("");
  using failing = Bun.serve({
    port: 0,
    fetch: () => Response.json({ error: "internal", message: "Internal error" }, { status: 500 }),
  });
  const broken = createApi(connect(failing.url.origin, storage.auth));
  expect(describeError(await refused(broken.createNote({ title: "x" })))).toEqual({
    title: "Internal error",
  });
});

describe("signing in again, for a permission the sign-in lacks", () => {
  /** Signed in before the extension asked to write; the next sign-in asks for everything. */
  const signedInBefore = async (next: () => Promise<StoredOAuth> = signInWith()) => {
    const old = await signInWith(["notes:read:self", "views:read:self"])();
    const storage = memoryAuth(next);
    storage.set(old);
    const connection = connect(url, storage.auth);
    return { old, storage, connection, api: createApi(connection) };
  };
  const works = async ({ access_token }: StoredOAuth) =>
    (
      await fetch(new URL("/api/notes?limit=1", server.url), {
        headers: { authorization: `Bearer ${access_token}` },
      })
    ).ok;

  test("what was refused then works, and the old sign-in ends at the server", async () => {
    const { old, api, connection } = await signedInBefore();
    expect(lacksPermission(await refused(api.createNote({ title: "Refused" })))).toBe(true);

    await connection.signInAgain();
    expect((await api.createNote({ title: "Allowed" })).title).toBe("Allowed");
    expect(await works(old)).toBe(false);
  });

  test("the old sign-in goes on working until the new one is approved, and after it is cancelled", async () => {
    const consent = Promise.withResolvers<StoredOAuth>();
    const { old, api, storage, connection } = await signedInBefore(() => consent.promise);
    const again = connection.signInAgain();
    expect(Array.isArray(await api.listNotes(""))).toBe(true);

    consent.reject(new Error("cancelled"));
    expect(await again.catch((e: Error) => e.message)).toBe("cancelled");
    expect(storage.kept()).toEqual(old);
    expect(Array.isArray(await api.listNotes(""))).toBe(true);
  });

  test("a renewal made by another process meanwhile doesn't put the old sign-in back", async () => {
    const { old, api, storage, connection } = await signedInBefore();
    const renewing = Promise.withResolvers<void>();
    const renewed = storage.auth.withLock(async () => {
      await renewing.promise;
      await storage.auth.write({ ...old, access_token: "padat_renewed" });
    });
    const again = connection.signInAgain();
    // Long enough for the new sign-in to be approved while the renewal still holds the lock.
    await Bun.sleep(300);
    renewing.resolve();
    await Promise.all([renewed, again]);
    expect((await api.createNote({ title: "Still the new one" })).title).toBe("Still the new one");
    expect(storage.counts.signIns).toBe(1);
  });

  test("a renewal that ends after the new sign-in was kept doesn't write over it", async () => {
    const { old, storage } = await signedInBefore();
    const fresh = await signInWith()();
    // Raycast's lock stops waiting after a while, so both can hold it on a slow server.
    const renewed = renewHeld(
      {
        ...storage.auth,
        read: async () => {
          const kept = storage.kept();
          storage.set(fresh);
          return kept;
        },
      },
      url,
      old.refresh_token,
    );
    expect(await renewed).toEqual(fresh);
    expect(storage.kept()).toEqual(fresh);
  });

  test("a permission this extension doesn't know isn't offered, since a new sign-in won't have it", async () => {
    const { storage } = await signedInBefore();
    using newer = Bun.serve({
      port: 0,
      fetch: () =>
        Response.json(
          {
            error: "forbidden",
            message: "This credential lacks the scope pins:write:self",
            rule: "scopeLacking",
            params: ["pins:write:self"],
          },
          { status: 403 },
        ),
    });
    const error = await refused(createApi(connect(newer.url.origin, storage.auth)).pinNote("x"));
    expect(lacksPermission(error)).toBe(false);
    expect(describeError(error)).toEqual({
      title: "Not allowed",
      message: "This credential lacks the scope pins:write:self",
    });
  });

  test("asked for twice, it opens one consent screen", async () => {
    const { storage, connection } = await signedInBefore();
    await Promise.all([connection.signInAgain(), connection.signInAgain()]);
    expect(storage.counts.signIns).toBe(1);
  });

  test("a refusal that isn't the server's own doesn't ask for it", async () => {
    const { storage } = await signedInBefore();
    using proxy = Bun.serve({ port: 0, fetch: () => new Response("Blocked", { status: 403 }) });
    const error = await refused(createApi(connect(proxy.url.origin, storage.auth)).listNotes(""));
    expect(lacksPermission(error)).toBe(false);
    expect(describeError(error).message ?? "").not.toContain("Sign in again");
  });
});

describe("a server of another version", () => {
  /** This server, with what `change` answers in its place. */
  const otherVersion = (
    change: (path: string, req: Request, real: () => Promise<Response>) => Promise<Response>,
  ) =>
    Bun.serve({
      port: 0,
      fetch: async (req) => {
        const { pathname, search } = new URL(req.url);
        const body = req.method === "GET" ? undefined : await req.text();
        const headers = new Headers(req.headers);
        headers.delete("host");
        return change(pathname, req, async () => {
          const res = await fetch(`${url}${pathname}${search}`, {
            method: req.method,
            headers,
            ...(body && { body }),
          });
          return new Response(res.status === 204 ? null : await res.text(), {
            status: res.status,
            headers: { "content-type": "application/json" },
          });
        });
      },
    });
  const METADATA = "/.well-known/oauth-authorization-server";
  const missing = () =>
    Promise.resolve(
      Response.json({ error: "notFound", message: "No such endpoint" }, { status: 404 }),
    );

  test("one without a permission is asked only for those it has, and the other commands work", async () => {
    using older = otherVersion(async (path, _req, real) => {
      if (path.endsWith("/share")) return missing();
      if (path !== METADATA) return real();
      const metadata = (await (await real()).json()) as { scopes_supported: string[] };
      return Response.json({
        ...metadata,
        scopes_supported: metadata.scopes_supported.filter((s) => s !== "shares:write:self"),
      });
    });
    const asked = askedScopes(await discover(older.url.origin));
    expect(asked).toEqual(SCOPES.filter((s) => s !== "shares:write:self"));

    const { api } = signedIn(undefined, older.url.origin);
    const note = await api.createNote({ title: "On an older server" });
    expect((await api.listNotes("older server")).map((n) => n.id)).toContain(note.id);
    await api.deleteNote(note);
    await api.restoreNote(note.id);
    const error = await refused(api.shareNote(note.id));
    expect(describeError(error).title).toBe("Update your server to use this");
  });

  test("one whose metadata lists no permission is asked for all of them", async () => {
    for (const listed of [{}, { scopes_supported: [] }, { scopes_supported: "notes:read:self" }]) {
      using older = otherVersion(async (_path, _req, real) => {
        const { scopes_supported: _, ...metadata } = (await (await real()).json()) as Record<
          string,
          unknown
        >;
        return Response.json({ ...metadata, ...listed });
      });
      expect(askedScopes(await discover(older.url.origin))).toEqual(SCOPES);
    }
  });

  test("a route it lacks asks for an update, and a note that is gone still says so", async () => {
    const { api, storage } = signedIn();
    const note = await api.createNote({ title: "Soon gone" });
    await api.deleteNote(note);
    expect(describeError(await refused(api.getNote(note.id))).title).toBe("Note not found");

    using older = otherVersion(missing);
    const through = createApi(connect(older.url.origin, storage.auth));
    expect(await refused(through.listTemplates())).toMatchObject({
      message: "Update your server to use this",
    });
    // The path is there, but not what this asks of it.
    using without = otherVersion(() =>
      Promise.resolve(
        Response.json(
          { error: "methodNotAllowed", message: "Method not allowed" },
          { status: 405 },
        ),
      ),
    );
    const other = createApi(connect(without.url.origin, storage.auth));
    expect(describeError(await refused(other.pinNote(note.id))).title).toBe(
      "Update your server to use this",
    );
  });

  test("a view with a layout from a newer server is one of the list, shown as a plain one", async () => {
    using newer = otherVersion(() =>
      Promise.resolve(
        Response.json([
          { id: "1", name: "Board", query: "#a", layout: "board", options: {} },
          { id: "2", name: "Orbit", query: "#b", layout: "orbit", options: { rings: 3 } },
          { id: "3", name: "None", query: "#c" },
        ]),
      ),
    );
    const { api, storage } = signedIn();
    await api.listNotes("");
    const through = createApi(connect(newer.url.origin, storage.auth));
    const views = await through.listViews();
    expect(views.map((v) => [v.name, isBoard(v)])).toEqual([
      ["Board", true],
      ["Orbit", false],
      ["None", false],
    ]);
    expect(through.viewUrl(views[1]!)).toEndWith("/notes?view=Orbit");
  });
});

test("a date that is missing or wrong shows nothing in its place", () => {
  for (const wrong of [undefined, null, "", "soon"]) {
    expect(dateTime(wrong)).toBeUndefined();
    expect(ago(wrong)).toBeUndefined();
  }
  const now = Date.now();
  const before = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  expect(dateTime(before(0))).toBe(new Date(now).toLocaleString());
  expect([0, 5, 180, 2880].map((minutes) => ago(before(minutes)))).toEqual([
    "now",
    "5m",
    "3h",
    "2d",
  ]);
  expect(ago("2020-06-15T12:00:00Z")).toContain("15");
});

test("before signing in to another computer without https, it says that the sign-in isn't encrypted", () => {
  const warns = (at: string) => connectWords(at, REDIRECT).includes("isn't encrypted");
  for (const open of [
    "http://pad.example.com",
    "HTTP://192.168.0.10:7777",
    "http://localhost.evil.com",
  ])
    expect([open, warns(open)]).toEqual([open, true]);
  for (const safe of [
    "https://pad.example.com",
    DEFAULT_URL,
    "http://localhost:7777",
    "http://[::1]:7777",
  ])
    expect([safe, warns(safe)]).toEqual([safe, false]);
  // First, where Raycast can't cut it.
  expect(connectWords("http://pad.example.com", REDIRECT)).toStartWith(
    "This sign-in isn't encrypted",
  );
});

describe("keeping the sign-in alive", () => {
  test("an access token about to end is renewed before the request", async () => {
    const { api, storage } = signedIn();
    await api.listNotes("");
    const first = storage.kept()!;
    storage.set({ ...first, expires_at: Date.now() });

    await api.listNotes("");
    expect(storage.kept()!.refresh_token).not.toBe(first.refresh_token);
    expect(storage.counts.signIns).toBe(1);
  });

  test("a refused access token is renewed once and the request tried again once", async () => {
    const { api, storage } = signedIn();
    await api.listNotes("");
    storage.set({ ...storage.kept()!, access_token: "padat_wrong" });

    expect(Array.isArray(await api.listNotes(""))).toBe(true);
    expect(storage.counts.signIns).toBe(1);
  });

  test("requests made together spend the refresh token once, so the sign-in survives", async () => {
    const { api, storage } = signedIn();
    await api.listNotes("");
    storage.set({ ...storage.kept()!, expires_at: Date.now() });
    const writes = storage.counts.writes;

    await Promise.all([api.listNotes(""), api.listPins(), api.listTags()]);
    expect(storage.counts.writes).toBe(writes + 1);
    expect(storage.counts.signIns).toBe(1);
  });

  test("a sign-in the server ended asks the person for a new one", async () => {
    const { api, storage, connection } = signedIn();
    await api.listNotes("");
    const ended = storage.kept()!;
    await connection.signOut();
    storage.set(ended);

    await api.listNotes("");
    expect(storage.counts.signIns).toBe(2);
  });

  test("requests made together after the sign-in ended ask for one new sign-in", async () => {
    const { api, storage, connection } = signedIn();
    await api.listNotes("");
    const ended = storage.kept()!;
    await connection.signOut();
    storage.set(ended);

    await Promise.all([api.listNotes(""), api.listPins(), api.listTags()]);
    expect(storage.counts.signIns).toBe(2);
  });

  test("signing out ends the grant at the server", async () => {
    const { api, storage, connection } = signedIn();
    await api.listNotes("");
    const { access_token } = storage.kept()!;
    await connection.signOut();

    expect(storage.kept()).toBeUndefined();
    const res = await fetch(new URL("/api/notes", server.url), {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(res.status).toBe(401);
  });
});

test("the server's address defaults to the local server, without trailing slashes", () => {
  expect(serverUrl(undefined)).toBe(DEFAULT_URL);
  expect(serverUrl("  ")).toBe("http://127.0.0.1:7777");
  expect(serverUrl("https://pad.example.com//")).toBe("https://pad.example.com");
});

test("the extension's package.json holds the manifest (`bun manifest.ts` writes it)", () => {
  const text = readFileSync(join(ROOT, "integrations/apps/raycast/package.json"), "utf8");
  expect(holdsManifest(text)).toBe(true);
});

test("Raycast asks for the server's address before the first sign-in: it is required, with none filled in", () => {
  const address = manifest.preferences.find((p) => p.name === "url")!;
  expect(address.required).toBe(true);
  expect(address).not.toHaveProperty("default");
});
