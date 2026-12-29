// The scratchpad's HTTP API as this extension calls it, kept apart from Raycast so a test drives it
// against a real server. Raycast's side (preferences, its OAuth overlay, its storage) is api.ts.
import { renewHeld, revoke, type SignInStore } from "@/client/oauth";
import type { StoredOAuth } from "@/modules/access/domain/oauth";
import type { Scope } from "@/modules/access/domain/scopes";
import { ifMatchHeader } from "@/modules/notes/domain/versions";
import { queryProblems } from "@/modules/search/domain/query-problems";
import type {
  AnsweredNote,
  FullRevision,
  ListedNote,
  NewNote,
  Note,
  NoteInput,
  Revision,
  ShareResult,
  Tag,
  Template,
  View,
} from "@/shared/domain/domain";
import { readError } from "@/shared/domain/errors";
import { REQUEST_ID_HEADER, withRequestId } from "@/shared/domain/operations";
import { notePath, PAGES } from "@/shared/domain/pages";
import { type Problem, problemText } from "@/shared/domain/problems";

export type { Note, Revision, Template, View };

/** Where a scratchpad runs unless the person names another: their own machine's. */
export const DEFAULT_URL = "http://127.0.0.1:7777";

/** The name it registers with: the server records its writes as through the client `raycast`. */
export const CLIENT_NAME = "Raycast";

/**
 * What the commands do, and nothing more, since the person reads each on the consent screen:
 * deleting needs restoring for its undo, and a share link is made or ended, never listed.
 */
export const SCOPES: readonly Scope[] = [
  "notes:read:self",
  "notes:write:self",
  "notes:delete:self",
  "trash:restore:self",
  "views:read:self",
  "shares:write:self",
];

/** The server's address as typed, without the trailing slashes a path would be joined after. */
export const serverUrl = (typed: string | undefined) =>
  (typed?.trim() || DEFAULT_URL).replace(/\/+$/, "");

export class ScratchpadError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    /** Every field that is wrong, when that is why; `message` is the first one's. */
    readonly problems: readonly Problem[] = [],
  ) {
    super(message);
  }
}

/** The sign-in every command and the widget share, and how to make a new one. */
export type Auth = SignInStore & {
  /** A new sign-in, approved by the person; throws where nobody can approve (the widget). */
  signIn: () => Promise<StoredOAuth>;
  /** Forgets the sign-in kept here. */
  clear: () => Promise<void>;
};

// An access token is renewed this long before it ends, so a request doesn't race its clock.
const EARLY_MS = 60_000;

/** How long an answer may take, whole: someone is looking at the screen. */
const ANSWER_MS = 15_000;

// How a connection that was never made fails: nothing was sent, so nothing can have been saved.
const NEVER_SENT = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
]);

/** Node tells it in the error's cause, and Bun in the error itself. */
const neverSent = (error: unknown) => {
  const { code, cause } = error as { code?: unknown; cause?: { code?: unknown } };
  return [code, cause?.code].some((c) => typeof c === "string" && NEVER_SENT.has(c));
};

/**
 * A request that got no answer of the server's. A write may have reached it all the same, and
 * sending it again would then save it twice: `doubt` says what may have happened.
 */
const unanswered = (why: string, doubt: string | undefined) =>
  doubt === undefined
    ? new ScratchpadError("unreachable", why, 0)
    : new ScratchpadError("unconfirmed", doubt, 0);

/** What a write that got no answer may have done all the same, unless the call says it better. */
const MAY_BE_DONE = "The change may have been made";

/** Requests to the API at `url`, signed in through `auth`. */
export function connect(url: string, auth: Auth, { answerMs = ANSWER_MS } = {}) {
  // One renewal at a time in this process; renewHeld's lock keeps the other processes out.
  let renewing: Promise<StoredOAuth | undefined> | undefined;
  const renew = (held: string) =>
    (renewing ??= renewHeld(auth, url, held).finally(() => {
      renewing = undefined;
    }));

  // One sign-in at a time: requests made together (a command's first ones) wait on the same one,
  // since Raycast shows one consent overlay at a time and a second would cancel the first. What is
  // kept is checked inside it too, so no request clears a sign-in another has just made. `held` is
  // the refresh token of a sign-in the server ended (signed out elsewhere, revoked, or the app
  // forgotten); none when there was no sign-in at all.
  let signingIn: Promise<StoredOAuth> | undefined;
  const signIn = (held?: string) =>
    (signingIn ??= (async () => {
      const kept = await auth.read();
      if (kept && kept.refresh_token !== held) return kept;
      if (kept) await auth.clear();
      const fresh = await auth.signIn();
      await auth.write(fresh);
      return fresh;
    })().finally(() => {
      signingIn = undefined;
    }));

  const tokens = async () => {
    const kept = await auth.read();
    if (!kept) return signIn();
    if (kept.expires_at - EARLY_MS > Date.now()) return kept;
    return (await renew(kept.refresh_token)) ?? signIn(kept.refresh_token);
  };

  const send = async (path: string, init: RequestInit, held: StoredOAuth) => {
    const headers = new Headers(init.headers);
    headers.set("accept", "application/json");
    if (init.body) headers.set("content-type", "application/json");
    headers.set("authorization", `Bearer ${held.access_token}`);
    headers.set("x-pad-client", "raycast");
    return fetch(`${url}${path}`, { ...init, headers, signal: AbortSignal.timeout(answerMs) });
  };

  const failure = (error: unknown, doubt: string | undefined) => {
    if (error instanceof Error && error.name === "TimeoutError")
      return unanswered(`${url} didn't answer in ${answerMs / 1000} seconds`, doubt);
    return unanswered(
      `Could not reach ${url}: ${String(error)}`,
      neverSent(error) ? undefined : doubt,
    );
  };

  // A 401 renews the sign-in once and tries again once: a second refusal is the server's answer.
  async function request<T>(
    path: string,
    init: RequestInit = {},
    doubt = init.method === undefined ? undefined : MAY_BE_DONE,
  ): Promise<T> {
    const ask = (as: StoredOAuth) =>
      send(path, init, as).catch((error: unknown) => {
        throw failure(error, doubt);
      });
    const held = await tokens();
    let res = await ask(held);
    if (res.status === 401)
      res = await ask((await renew(held.refresh_token)) ?? (await signIn(held.refresh_token)));
    if (!res.ok) {
      const { code, message, problems } = readError(await res.json().catch(() => null));
      // The API's failures have a code: without one, a proxy answered for a server that may have saved.
      if (code === undefined && res.status >= 500 && doubt !== undefined)
        throw new ScratchpadError("unconfirmed", doubt, res.status);
      // A refusal says what to change; for a failure of the server's, its id is what helps.
      const id = res.status >= 500 ? res.headers.get(REQUEST_ID_HEADER) : null;
      throw new ScratchpadError(
        code ?? "http",
        withRequestId(message ?? `HTTP ${res.status}`, id),
        res.status,
        problems,
      );
    }
    if (res.status === 204) return undefined as T;
    // Cut on the way, or a page of something in between: either way, not what the server answered.
    return (await res.json().catch((error: unknown) => {
      throw failure(error, doubt);
    })) as T;
  }

  /** Ends the grant at the server too, so it leaves Account & access › Connected apps. */
  async function signOut() {
    const kept = await auth.read();
    await auth.clear();
    if (kept) await revoke(url, kept);
  }

  return { url, request, signOut };
}

export type Connection = ReturnType<typeof connect>;

/** How many a list asks for at a time: the next ones come as the person scrolls. */
export const PAGE_SIZE = 50;

/** One page of a list as Raycast's hooks take it: a full page may have another after it. */
export const pageOf = <T>(data: T[]) => ({ data, hasMore: data.length === PAGE_SIZE });

const paged = (page: number) =>
  new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });

const at = (id: string) => `/api/notes/${encodeURIComponent(id)}`;

/** Every call the commands and the widget make. Writes send the version read, in If-Match. */
export function createApi({ url, request }: Pick<Connection, "url" | "request">) {
  return {
    noteUrl: (id: string) => `${url}${notePath(id)}`,
    viewUrl: (view: View) => `${url}/notes?view=${encodeURIComponent(view.name)}`,

    /** The trash, in the app: what is there is restored or purged from it. */
    trashUrl: () => `${url}${PAGES.trash}`,

    listNotes: (q: string, limit = PAGE_SIZE, offset = 0) => {
      const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (q.trim()) params.set("q", q.trim());
      return request<ListedNote[]>(`/api/notes?${params}`);
    },
    getNote: (id: string) => request<Note>(at(id)),
    createNote: (input: NewNote) =>
      request<AnsweredNote>(
        "/api/notes",
        { method: "POST", body: JSON.stringify(input) },
        "The note may have been saved",
      ),
    updateNote: (note: Note, patch: NoteInput) =>
      request<AnsweredNote>(at(note.id), {
        method: "PATCH",
        headers: { "if-match": ifMatchHeader(note.updated_at) },
        body: JSON.stringify(patch),
      }),
    /** At the end of the note as it is now: nothing is overwritten, so it needs no version. */
    appendNote: (id: string, text: string) =>
      request<AnsweredNote>(
        `${at(id)}/append`,
        { method: "POST", body: JSON.stringify({ text }) },
        "The text may have been appended",
      ),
    deleteNote: (note: Note) =>
      request<void>(at(note.id), {
        method: "DELETE",
        headers: { "if-match": ifMatchHeader(note.updated_at) },
      }),
    restoreNote: (id: string) => request<Note>(`${at(id)}/restore`, { method: "POST" }),

    /** The notes whose [[from]] links a rename would rewrite; empty when another note still has `from`. */
    previewLinkRename: (id: string, from: string) =>
      request<Note[]>(`${at(id)}/links/rename?from=${encodeURIComponent(from)}`),
    /** `note` as it is after the rename: its version guards the rewrite. */
    renameLinks: (note: Note, from: string) =>
      request<Note[]>(`${at(note.id)}/links/rename`, {
        method: "POST",
        headers: { "if-match": ifMatchHeader(note.updated_at) },
        body: JSON.stringify({ from }),
      }),

    /** The pinned notes, in the order they were pinned. */
    listPins: () => request<Note[]>("/api/pins"),
    pinNote: (id: string) =>
      request<void>(`/api/pins/${encodeURIComponent(id)}`, { method: "PUT" }),
    unpinNote: (id: string) =>
      request<void>(`/api/pins/${encodeURIComponent(id)}`, { method: "DELETE" }),

    listTemplates: () => request<Template[]>("/api/templates"),

    /** A page of a note's history, the latest first. */
    listRevisions: (id: string, page = 0) =>
      request<Revision[]>(`${at(id)}/revisions?${paged(page)}`),
    getRevision: (id: string, rev: number) => request<FullRevision>(`${at(id)}/revisions/${rev}`),

    listTags: () => request<Tag[]>("/api/tags"),
    listViews: () => request<View[]>("/api/views"),

    /** One link per note: sharing again answers the same one, so this is safe to retry. */
    shareNote: (id: string) => request<ShareResult>(`${at(id)}/share`, { method: "POST" }),
    unshareNote: (id: string) => request<void>(`${at(id)}/share`, { method: "DELETE" }),
  };
}

export type Api = ReturnType<typeof createApi>;

/** A failure as a toast or an empty view says it. */
export function describeError(error: unknown): { title: string; message?: string } {
  if (!(error instanceof ScratchpadError))
    return {
      title: "Something went wrong",
      message: error instanceof Error ? error.message : String(error),
    };
  if (error.status === 401) return { title: "Signed out", message: error.message };
  // The message names the scope the sign-in lacks: signing in again can ask for it.
  if (error.status === 403) return { title: "Not allowed", message: error.message };
  if (error.status === 412)
    return { title: "The note changed since you opened it", message: "Reload and try again" };
  // The doubt is the title: a message over a closed window shows nothing else.
  if (error.code === "unconfirmed")
    return {
      title: error.message,
      message: "The server's answer didn't arrive. Look before you try again.",
    };
  if (error.code === "unreachable") return { title: "Server unavailable", message: error.message };
  const others = error.problems.filter((p) => p.message !== error.message);
  return { title: error.message, ...(others.length > 0 && { message: inLines(others) }) };
}

const inLines = (problems: readonly Problem[]) => problems.map(problemText).join("\n");

/** A note saved, as a toast says it: with what is wrong in it, which never refuses the save. */
export function describeSaved(
  title: string,
  // An older server tells none.
  { problems = [] }: Partial<Pick<AnsweredNote, "problems">>,
): { title: string; message?: string } {
  if (problems.length === 0) return { title };
  const mistakes = problems.length === 1 ? "a mistake" : `${problems.length} mistakes`;
  return { title: `${title}, with ${mistakes} in it`, message: inLines(problems) };
}

/** What is wrong with a search, or undefined: the notes it finds are shown all the same. */
export const describeSearch = (query: string) => inLines(queryProblems(query)) || undefined;

// The body as one line of plain text, its lines joined by " · ", for a widget or a subtitle: the API's list has no
// preview of its own.
// Drops fenced blocks, tables, rules and a first heading that repeats the title; keeps the words of links.
export function notePreview(body: string, maxLength = 140, title?: string): string {
  const words: string[] = [];
  let fenced = false;
  for (const raw of body.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || /^\s*\|/.test(raw) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(raw)) continue;
    const line = raw
      .replace(/<!--.*?-->/g, "")
      .replace(/^\s*#{1,6}\s+/, "")
      .replace(/^\s*>\s?/, "")
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
      .replace(/^\[[ xX]\]\s+/, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__|~~|`)(.+?)\1/g, "$2")
      .replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, "$1$2")
      .trim();
    if (!line || (words.length === 0 && title !== undefined && line === title.trim())) continue;
    words.push(line);
    if (words.join(" · ").length >= maxLength) break;
  }
  const text = words.join(" · ").replace(/\s+/g, " ");
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}
