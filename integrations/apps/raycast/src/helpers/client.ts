// The scratchpad's HTTP API as this extension calls it, kept apart from Raycast so a test drives it
// against a real server. Raycast's side (preferences, its OAuth overlay, its storage) is api.ts.
import { type Endpoints, renewHeld, revoke, type SignInStore } from "@/client/oauth";
import { isLoopbackRedirect, type StoredOAuth } from "@/modules/access/domain/oauth";
import type { Scope } from "@/modules/access/domain/scopes";
import { deriveTitle } from "@/modules/notes/domain/title";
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
import { type ErrorCode, isErrorCode, readError } from "@/shared/domain/errors";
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

/**
 * What to ask this server for. It refuses a whole sign-in over one scope it doesn't know, so the
 * command that needs that one says so instead, and the others work.
 */
export const askedScopes = ({ scopes_supported = [] }: Endpoints): readonly Scope[] => {
  const known = SCOPES.filter((scope) => scopes_supported.includes(scope));
  return known.length > 0 ? known : SCOPES;
};

/** What the person reads before they sign in to `url`; the warning first, where it isn't cut. */
export const connectWords = (url: string, redirect: string) =>
  [
    /^http:/i.test(url) &&
      !isLoopbackRedirect(url) &&
      "This sign-in isn't encrypted, because the address has no https: others on the network could read it and your notes.",
    `Connect Raycast to ${url}.`,
    `If the server says the address isn't trusted, add ${redirect} under Account & access › Connected apps › Trusted redirect URIs, then connect again.`,
  ]
    .filter(Boolean)
    .join(" ");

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
    /** The scope the sign-in lacks, when that is why. */
    readonly lacks?: string,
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

/** How long the server may be silent, before its answer or in the middle of it: a slow one goes on. */
const SILENCE_MS = 15_000;

/** The slowest a text may go up, in characters a millisecond: the server is silent until it has it. */
const SLOWEST_UPLOAD = 20;

// How a connection that was never made fails: nothing was sent, so nothing can have been saved.
const NEVER_SENT = new Set<unknown>([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
]);

/** A certificate is refused before anything is sent: Node has a code for each way it is wrong. */
const BAD_CERTIFICATE = /CERT|^UNABLE_TO_/;

type Failed = { code?: unknown; syscall?: unknown; errors?: Failed[]; cause?: Failed };

/**
 * Node tells it in the error's cause, with one error for each address it tried, and Bun in the
 * error itself. Other codes, such as a network that is gone, also end a connection that had sent
 * all of it: only `connect` says it hadn't.
 */
const neverSent = ({ code, syscall, errors, cause }: Failed): boolean =>
  NEVER_SENT.has(code) ||
  (typeof code === "string" && BAD_CERTIFICATE.test(code)) ||
  syscall === "connect" ||
  (errors !== undefined && errors.length > 0 && errors.every(neverSent)) ||
  (cause !== undefined && neverSent(cause));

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

/** The whole of an answer, calling `heard` at each piece of it. */
async function readText(res: Response, heard: () => void) {
  const reader = res.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    heard();
    const next = await reader?.read();
    if (!next || next.done) return text + decoder.decode();
    text += decoder.decode(next.value, { stream: true });
  }
}

/** How a server without a route answers, or without what is asked of it: a note that is gone has its own code. */
const NOT_THERE: ReadonlySet<string> = new Set<ErrorCode>(["notFound", "methodNotAllowed"]);

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** Requests to the API at `url`, signed in through `auth`. */
export function connect(url: string, auth: Auth, { silenceMs = SILENCE_MS } = {}) {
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
  const oneSignIn = (run: () => Promise<StoredOAuth>) =>
    (signingIn ??= run().finally(() => {
      signingIn = undefined;
    }));
  const signIn = (held?: string) =>
    oneSignIn(async () => {
      const kept = await auth.read();
      if (kept && kept.refresh_token !== held) return kept;
      if (kept) await auth.clear();
      const fresh = await auth.signIn();
      await auth.write(fresh);
      return fresh;
    });

  /**
   * A new sign-in in place of one that works but lacks a permission. The old one stays until the
   * person approves, and is then ended at the server. Kept under the lock, or a renewal under way
   * in another process would put the old one back.
   */
  const signInAgain = () =>
    oneSignIn(async () => {
      const fresh = await auth.signIn();
      const old = await auth.withLock(async () => {
        const kept = await auth.read();
        await auth.write(fresh);
        return kept;
      });
      if (old) await revoke(url, old);
      return fresh;
    });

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

    const silence = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = (longer = 0) => {
      clearTimeout(timer);
      timer = setTimeout(
        () => silence.abort(new DOMException("The server went silent", "TimeoutError")),
        silenceMs + longer,
      );
    };
    wait(typeof init.body === "string" ? init.body.length / SLOWEST_UPLOAD : 0);
    try {
      const res = await fetch(`${url}${path}`, { ...init, headers, signal: silence.signal });
      try {
        return { res, text: await readText(res, wait) };
      } catch (error) {
        // A refusal is one by its status, even when its words are cut.
        if (res.ok) throw error;
        return { res, text: "" };
      }
    } finally {
      clearTimeout(timer);
    }
  };

  const failure = (error: unknown, doubt: string | undefined) => {
    if (error instanceof Error && error.name === "TimeoutError")
      return unanswered(`${url} didn't answer in time`, doubt);
    return unanswered(
      `Could not reach ${url}: ${String(error)}`,
      neverSent(error as Failed) ? undefined : doubt,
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
    let { res, text } = await ask(held);
    if (res.status === 401)
      ({ res, text } = await ask(
        (await renew(held.refresh_token)) ?? (await signIn(held.refresh_token)),
      ));
    if (!res.ok) {
      const { code, message, problems, rule, params } = readError(parsed(text));
      // Without a code of the API's, a proxy answered for a server that may have saved.
      if (!isErrorCode(code) && res.status >= 500 && doubt !== undefined)
        throw new ScratchpadError("unconfirmed", doubt, res.status);
      if (code !== undefined && NOT_THERE.has(code))
        throw new ScratchpadError(code, "Update your server to use this", res.status);
      // A refusal says what to change; for a failure of the server's, its id is what helps.
      const id = res.status >= 500 ? res.headers.get(REQUEST_ID_HEADER) : null;
      throw new ScratchpadError(
        code ?? "http",
        withRequestId(message ?? `HTTP ${res.status}`, id),
        res.status,
        problems,
        rule === "scopeLacking" ? params?.[0] : undefined,
      );
    }
    if (res.status === 204) return undefined as T;
    const answer = parsed(text);
    // A page of something in between, such as a network's own sign-in.
    if (answer === undefined) throw failure(new Error("the answer isn't a scratchpad's"), doubt);
    return answer as T;
  }

  /** Ends the grant at the server too, so it leaves Account & access › Connected apps. */
  async function signOut() {
    const kept = await auth.read();
    await auth.clear();
    if (kept) await revoke(url, kept);
  }

  return { url, request, signOut, signInAgain };
}

export type Connection = ReturnType<typeof connect>;

/** How many a list asks for at a time: the next ones come as the person scrolls. */
export const PAGE_SIZE = 50;

/** One page of a list as Raycast's hooks take it: a full page may have another after it. */
export const pageOf = <T>(data: T[]) => ({ data, hasMore: data.length === PAGE_SIZE });

const paged = (page: number) =>
  new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });

const at = (id: string) => `/api/notes/${encodeURIComponent(id)}`;

/** A note as a save answers it; without its problems when it had to be read again. */
type SavedNote = Note & Partial<Pick<AnsweredNote, "problems">>;

const holds = (note: Note, { title, body, tags }: NoteInput) =>
  // The server titles a note left without one.
  (title === undefined || (title.trim() || deriveTitle(body ?? note.body)) === note.title) &&
  (body === undefined || body === note.body) &&
  (tags === undefined || tags.toSorted().join() === note.tags.toSorted().join());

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
    /**
     * When the answer is lost, or the note changed since, it is read again: one that already holds
     * the edit was saved, by this try or by the one before it that got no answer.
     */
    updateNote: async (note: Note, patch: NoteInput): Promise<SavedNote> => {
      try {
        return await request<AnsweredNote>(at(note.id), {
          method: "PATCH",
          headers: { "if-match": ifMatchHeader(note.updated_at) },
          body: JSON.stringify(patch),
        });
      } catch (error) {
        const { code } = error as Partial<ScratchpadError>;
        if (code !== "unconfirmed" && code !== "noteChanged") throw error;
        const now = await request<Note>(at(note.id)).catch(() => undefined);
        if (now && holds(now, patch)) return now;
        throw error;
      }
    },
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

/** Whether a save may have happened, so that what is on the screen has to be read again. */
export const isUnconfirmed = (error: unknown) =>
  error instanceof ScratchpadError && error.code === "unconfirmed";

/** Whether a new sign-in can have what this one lacks: never a permission this version doesn't ask for. */
export const lacksPermission = (error: unknown) =>
  error instanceof ScratchpadError && SCOPES.some((scope) => scope === error.lacks);

/** A failure as a toast or an empty view says it. */
export function describeError(error: unknown): { title: string; message?: string } {
  if (!(error instanceof ScratchpadError))
    return {
      title: "Something went wrong",
      message: error instanceof Error ? error.message : String(error),
    };
  if (error.status === 401) return { title: "Signed out", message: error.message };
  if (lacksPermission(error))
    return {
      title: "Your sign-in lacks a permission",
      message: `Sign in again to add it. ${error.message}`,
    };
  if (error.status === 403) return { title: "Not allowed", message: error.message };
  if (error.status === 412)
    return { title: "The note changed since you opened it", message: "Reload and try again" };
  // The doubt is the title, and what to do comes first: Raycast cuts a message that doesn't fit.
  if (error.code === "unconfirmed")
    return {
      title: error.message,
      message: "Look before you try again: no answer came",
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

/** Whether a view is a board; a layout this version doesn't know is shown as a plain list. */
export const isBoard = ({ layout }: Pick<View, "layout">) => layout === "board";

type MaybeDate = string | null | undefined;

const time = (iso: MaybeDate) => {
  const ms = Date.parse(iso ?? "");
  return Number.isNaN(ms) ? undefined : ms;
};

/** A date and time as this computer writes them, or nothing when the server gave none that reads. */
export const dateTime = (iso: MaybeDate) => {
  const ms = time(iso);
  return ms === undefined ? undefined : new Date(ms).toLocaleString();
};

/** "now", "5m", "3h", "2d", then the date: a widget row has little room. */
export function ago(iso: MaybeDate) {
  const ms = time(iso);
  if (ms === undefined) return undefined;
  const minutes = Math.floor((Date.now() - ms) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d`;
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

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
