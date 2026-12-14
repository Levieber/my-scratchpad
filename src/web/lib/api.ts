// Browser client for the same HTTP API the CLI and agents use.

import type { ActivityChange, ActivityEntry, RevertResult } from "@/shared/activity";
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
  Space,
  View,
  ViewPatch,
} from "@/shared/domain";
import { readError } from "@/shared/errors";
import type { PropertyUse } from "@/shared/properties";
import { timeZoneFor } from "@/shared/query";
import type { Trash } from "@/shared/trash";
import { ifMatchHeader } from "@/shared/versions";
import { timeZone } from "@/web/lib/time-zone";
import { exportPath } from "@/web/lib/transfer";

export type {
  ActivityChange,
  ActivityEntry,
  FullRevision,
  NewView,
  Note,
  NoteDiff,
  NoteInput,
  ResolvedLink,
  RevertResult,
  Revision,
  Share,
  SharedNote,
  SharePreview,
  Space,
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

async function req<T>(
  method: string,
  path: string,
  body?: unknown,
  extra: Record<string, string> = {},
): Promise<T> {
  const headers: Record<string, string> = { "x-pad-author": "human", ...extra };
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

type ListArgs = Partial<Record<"q" | "parent" | "space", string | null>> & {
  pages?: boolean;
  limit?: number;
  offset?: number;
};

/** The arguments given, as a query string's. */
export const params = (q: Record<string, string | number | boolean | null | undefined>) =>
  new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])));

export const api = {
  // Author and tags travel inside `q` as operators (shared/query.ts). `parent`: only the notes
  // under that page, `space` in that Space; `none` for those at the top, or in no Space. What is
  // empty (or 0, or false) is left out.
  list: (q: ListArgs) =>
    req<Note[]>("GET", `/api/notes?${params({ ...q, tz: timeZoneFor(q.q ?? "", timeZone()) })}`),
  /** How many notes the search finds, every page of them. */
  count: (q: string, space: string | null = null) =>
    req<{ count: number }>(
      "GET",
      `/api/notes/count?${params({ q, space, tz: timeZoneFor(q, timeZone()) })}`,
    ),
  get: (id: string) => req<Note>("GET", `/api/notes/${id}`),
  backlinks: (id: string) => req<Note[]>("GET", `/api/notes/${id}/backlinks`),
  links: (id: string) => req<ResolvedLink[]>("GET", `/api/notes/${id}/links`),
  previewRenameLinks: (id: string, from: string) =>
    req<Note[]>("GET", `/api/notes/${id}/links/rename?from=${encodeURIComponent(from)}`),
  renameLinks: (id: string, from: string, ifMatch?: string) =>
    req<Note[]>(
      "POST",
      `/api/notes/${id}/links/rename`,
      { from },
      ifMatch ? { "if-match": ifMatchHeader(ifMatch) } : {},
    ),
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
  properties: () => req<PropertyUse[]>("GET", "/api/properties"),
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
  spaces: () => req<Space[]>("GET", "/api/spaces"),
  pin: (id: string) => req<void>("PUT", `/api/pins/${id}`),
  unpin: (id: string) => req<void>("DELETE", `/api/pins/${id}`),
  shares: () => req<Share[]>("GET", "/api/shares"),
  sharePreview: (id: string) =>
    req<SharePreview>("GET", `/api/notes/${id}/share?${params({ tz: timeZone() })}`),
  /** The same link if it has one; `embeds` and `links` also share what its views show and links name. */
  share: (id: string, with_: { embeds: boolean; links: boolean }) =>
    req<ShareResult>(
      "POST",
      `/api/notes/${id}/share?${params({ tz: timeZone() })}`,
      with_.embeds || with_.links ? with_ : undefined,
    ),
  unshare: (id: string) => req<void>("DELETE", `/api/notes/${id}/share`),
  revisions: (id: string) => req<Revision[]>("GET", `/api/notes/${id}/revisions?limit=100`),
  revision: (id: string, rev: number) =>
    req<FullRevision>("GET", `/api/notes/${id}/revisions/${rev}`),
  diff: (id: string, to: number) => req<NoteDiff>("GET", `/api/notes/${id}/diff?to=${to}`),
  activity: (q: { author?: string; limit?: number; offset?: number } = {}) => {
    const search = params(q).toString();
    return req<ActivityEntry[]>("GET", search ? `/api/activity?${search}` : "/api/activity");
  },
  /** How many of the agents' changes nobody has reviewed. */
  unreviewedCount: () =>
    req<{ count: number }>("GET", "/api/activity/count?author=agent&reviewed=false"),
  activityChange: (id: number) => req<ActivityChange>("GET", `/api/activity/${id}`),
  reviewActivity: (ids: readonly number[]) =>
    req<{ reviewed: ActivityEntry[] }>("POST", "/api/activity/reviewed", { ids }),
  revertActivity: (ids: readonly number[]) =>
    req<RevertResult>("POST", "/api/activity/revert", { ids }),
  /** Every note a search lists (all, for none), with their history unless off, the trash if asked. */
  exportArchive: (q: string, history: boolean, deleted = false) =>
    req<ExportArchive>("GET", exportPath(q, history, deleted)),
  importLimits: () => req<ImportLimits>("GET", "/api/import"),
  importArchive: (archive: unknown) => req<ImportResult>("POST", "/api/import", archive),
};
