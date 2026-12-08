// Browser client for the same HTTP API the CLI and agents use.
import type { ActivityEntry } from "@/shared/activity";
import type { ExportArchive, ImportLimits, ImportResult } from "@/shared/archive";
import type { Health } from "@/shared/build";
import type {
  FullRevision,
  Note,
  NoteDiff,
  NoteInput,
  NewView,
  ResolvedLink,
  Revision,
  Share,
  SharedNote,
  SharePreview,
  ShareResult,
  View,
  ViewPatch,
} from "@/shared/domain";
import { readError } from "@/shared/errors";
import type { Trash } from "@/shared/trash";
import { ifMatchHeader } from "@/shared/versions";
import { exportPath } from "@/web/lib/transfer";

export type {
  FullRevision,
  NewView,
  Note,
  NoteDiff,
  NoteInput,
  ResolvedLink,
  Revision,
  Share,
  SharedNote,
  SharePreview,
  Trash,
  View,
  ViewPatch,
};
export type Tag = { tag: string; count: number };

export class Unauthorized extends Error {}

/** The server couldn't be reached, and the service worker had nothing cached for the request. */
export class Offline extends Error {}

export class ApiError extends Error {
  constructor(
    public status: number,
    /** The API's stable error code (shared/errors.ts). */
    public code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

export const isApiError = (e: unknown, code: string) => e instanceof ApiError && e.code === code;

/**
 * A poll's read of a note, answered with `gone` once the note is deleted elsewhere: there is
 * nothing to tell the person at every poll, as "Note not found" would.
 */
export const unlessGone = <T, G>(read: Promise<T>, gone: G) =>
  read.catch((e: unknown): G => {
    if (isApiError(e, "noteNotFound")) return gone;
    throw e;
  });

const TOKEN_KEY = "pad-token";

export const token = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (v: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, v);
    } catch {}
  },
};

// Every request reports whether the server answered, so the app shows the connection as it is
// rather than guessing from navigator.onLine (which is true on a network with no route out).
const listeners = new Set<(online: boolean) => void>();
export function onConnectivity(fn: (online: boolean) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const report = (online: boolean) => listeners.forEach((fn) => fn(online));

// Who is acting: the person, unless an agent in the browser is acting through the page's components
// (lib/agent.ts), so the activity log tells them apart. Read when an action starts, and carried with
// its write, since most writes are sent later (a mutation, the outbox).
let author = "human";
export const currentAuthor = () => author;

/** Runs `act` with what it starts credited to `name`. */
export async function actingAs<T>(name: string, act: () => Promise<T>): Promise<T> {
  author = name;
  try {
    return await act();
  } finally {
    author = "human";
  }
}

async function req<T>(
  method: string,
  path: string,
  body?: unknown,
  extra: Record<string, string> = {},
): Promise<T> {
  const headers: Record<string, string> = { "x-pad-author": author, ...extra };
  const t = token.get();
  if (t) headers["authorization"] = `Bearer ${t}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch {
    report(false);
    throw new Offline();
  }
  // The service worker marks what it answered from its cache (public/sw.js).
  const cached = res.headers.has("x-pad-offline");
  report(!cached);
  if (cached && !res.ok) throw new Offline();
  if (res.status === 401) throw new Unauthorized();
  if (res.status === 204) return undefined as T;
  const data = await res.json();
  if (!res.ok) {
    const { code, message } = readError(data);
    throw new ApiError(res.status, code, message ?? code ?? res.statusText);
  }
  return data as T;
}

export const api = {
  // Kind, author and tags travel inside `q` as operators (shared/query.ts).
  /** `parent`: only the notes under that page; `none` for those at the top. */
  list: (q: { q?: string; parent?: string; limit?: number; offset?: number }) => {
    const p = new URLSearchParams();
    if (q.q) p.set("q", q.q);
    if (q.parent) p.set("parent", q.parent);
    if (q.limit) p.set("limit", String(q.limit));
    if (q.offset) p.set("offset", String(q.offset));
    return req<Note[]>("GET", `/api/notes?${p}`);
  },
  get: (id: string) => req<Note>("GET", `/api/notes/${id}`),
  backlinks: (id: string) => req<Note[]>("GET", `/api/notes/${id}/backlinks`),
  links: (id: string) => req<ResolvedLink[]>("GET", `/api/notes/${id}/links`),
  create: (input: NoteInput) => req<Note>("POST", "/api/notes", input),
  /** With `ifMatch` (the updated_at the edit started from), refused if the note changed since. */
  update: (id: string, patch: NoteInput, ifMatch?: string) =>
    req<Note>(
      "PATCH",
      `/api/notes/${id}`,
      patch,
      ifMatch ? { "if-match": ifMatchHeader(ifMatch) } : {},
    ),
  /** To Recently deleted, for TRASH_DAYS; `restore` brings it back. */
  delete: (id: string) => req<void>("DELETE", `/api/notes/${id}`),
  restore: (id: string) => req<Note>("POST", `/api/notes/${id}/restore`),
  tags: () => req<Tag[]>("GET", "/api/tags"),
  /** The commit the server was built from; absent from an older server. */
  health: () => req<Health>("GET", "/api/health"),
  views: () => req<View[]>("GET", "/api/views"),
  createView: (view: NewView) => req<View>("POST", "/api/views", view),
  /** Send only what changed: options merge into the view's, so others' survive. */
  updateView: (id: string, patch: ViewPatch) => req<View>("PATCH", `/api/views/${id}`, patch),
  deleteView: (id: string) => req<void>("DELETE", `/api/views/${id}`),
  restoreView: (id: string) => req<View>("POST", `/api/views/${id}/restore`),
  /** The view again under `name`, or the first free "<name> copy" the server picks. */
  copyView: (id: string, name?: string) => req<View>("POST", `/api/views/${id}/copy`, { name }),
  trash: () => req<Trash>("GET", "/api/trash"),
  /** Ends a note or view in Recently deleted; it stays in the server's backups until they expire. */
  purge: (id: string) => req<void>("DELETE", `/api/trash/notes/${id}`),
  purgeView: (id: string) => req<void>("DELETE", `/api/trash/views/${id}`),
  pins: () => req<Note[]>("GET", "/api/pins"),
  pin: (id: string, by = author) =>
    req<void>("PUT", `/api/pins/${id}`, undefined, { "x-pad-author": by }),
  unpin: (id: string, by = author) =>
    req<void>("DELETE", `/api/pins/${id}`, undefined, { "x-pad-author": by }),
  shares: () => req<Share[]>("GET", "/api/shares"),
  sharePreview: (id: string) => req<SharePreview>("GET", `/api/notes/${id}/share`),
  /** The same link if it has one; `embeds` and `links` also share what its views show and links name. */
  share: (id: string, with_: { embeds: boolean; links: boolean }) =>
    req<ShareResult>(
      "POST",
      `/api/notes/${id}/share`,
      with_.embeds || with_.links ? with_ : undefined,
    ),
  unshare: (id: string) => req<void>("DELETE", `/api/notes/${id}/share`),
  revisions: (id: string) => req<Revision[]>("GET", `/api/notes/${id}/revisions?limit=100`),
  revision: (id: string, rev: number) =>
    req<FullRevision>("GET", `/api/notes/${id}/revisions/${rev}`),
  diff: (id: string, to: number) => req<NoteDiff>("GET", `/api/notes/${id}/diff?to=${to}`),
  /** Every note a search lists (all, for none), with their history unless off, the trash if asked. */
  exportArchive: (q: string, history: boolean, deleted = false) =>
    req<ExportArchive>("GET", exportPath(q, history, deleted)),
  importLimits: () => req<ImportLimits>("GET", "/api/import"),
  importArchive: (archive: unknown) => req<ImportResult>("POST", "/api/import", archive),
  /** Every write, newest first; `author` is human, agent (anyone else) or a name. */
  activity: (q: { author?: string; reviewed?: boolean; limit?: number }) => {
    const p = new URLSearchParams();
    if (q.author) p.set("author", q.author);
    if (q.reviewed !== undefined) p.set("reviewed", String(q.reviewed));
    if (q.limit) p.set("limit", String(q.limit));
    return req<ActivityEntry[]>("GET", `/api/activity?${p}`);
  },
};

/**
 * A shared note, as anyone holding its link reads it: no token, no author, nothing to report
 * about the connection, since the page that asks shows no app (components/share/shared-page.tsx).
 */
export async function sharedNote(shareToken: string): Promise<SharedNote> {
  let res: Response;
  try {
    res = await fetch(`/api/shared/${encodeURIComponent(shareToken)}`);
  } catch {
    throw new Offline();
  }
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { code, message } = readError(data);
    throw new ApiError(res.status, code, message ?? code ?? res.statusText);
  }
  return data as SharedNote;
}
