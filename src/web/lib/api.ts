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
  RecurringRule,
  ResolvedLink,
  PropertyChange,
  Revision,
  Share,
  SharedNote,
  SharePreview,
  ShareResult,
  Space,
  Template,
  View,
  ViewPatch,
} from "@/shared/domain";
import { readError } from "@/shared/errors";
import type { NamedPages } from "@/shared/forms";
import type { TotalsAnswer } from "@/shared/formula";
import type { PropertyUse } from "@/shared/properties";
import { timeZoneFor } from "@/shared/query";
import type { Session } from "@/shared/sessions";
import type { Trash } from "@/shared/trash";
import { ifMatchHeader } from "@/shared/versions";
import { ApiError, Offline, TimedOut, Unauthorized } from "@/web/lib/api-error";
import { historyPath, type ListArgs, listPath, params, totalsPath } from "@/web/lib/api-query";
import { gate, throughGate } from "@/web/lib/session-gate";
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
  PropertyChange,
  RecurringRule,
  ResolvedLink,
  RevertResult,
  Revision,
  Share,
  SharedNote,
  SharePreview,
  Space,
  Template,
  Trash,
  View,
  ViewPatch,
};
export type { Session };
export type Tag = { tag: string; count: number };
export * from "@/web/lib/api-error";

// Every request reports whether the server answered, so the app shows the connection as it is
// rather than guessing from navigator.onLine (which is true on a network with no route out).
const listeners = new Set<(online: boolean) => void>();
export function onConnectivity(fn: (online: boolean) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const report = (online: boolean) => listeners.forEach((fn) => fn(online));

/** How long the server has to answer before the person is told it didn't. */
const ANSWER_MS = 15_000;
/** An archive is as large as the notes: its export and import are given longer. */
const ARCHIVE_MS = 120_000;

async function req<T>(
  method: string,
  path: string,
  body?: unknown,
  extra: Record<string, string> = {},
  timeoutMs = ANSWER_MS,
): Promise<T> {
  const headers: Record<string, string> = { "x-pad-author": "human", ...extra };
  if (body !== undefined) headers["content-type"] = "application/json";
  const send = async () => {
    // Not AbortSignal.timeout: a timer the tests' clock can move.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(path, {
        method,
        headers,
        signal: controller.signal,
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch {
      // The server answers slowly, or not at all: not a lost connection, which fails at once.
      if (controller.signal.aborted) throw new TimedOut();
      report(false);
      throw new Offline();
    } finally {
      clearTimeout(timer);
    }
  };
  const res = await throughGate(path, send);
  // The service worker marks what it answered from its cache (public/sw.js).
  const cached = res.headers.has("x-pad-offline");
  report(!cached);
  if (cached && !res.ok) throw new Offline();
  if (res.status === 401) throw new Unauthorized();
  if (res.status === 204) return undefined as T;
  const data = await res.json();
  if (!res.ok) {
    const { code, message, ...said } = readError(data);
    throw new ApiError(res.status, code, message ?? code ?? res.statusText, said);
  }
  return data as T;
}

export { params };

export const api = {
  /** Trades the token for a session cookie, which the page can't read. */
  signIn: (token: string) => req<void>("POST", "/api/session", { token }),
  signOut: async () => {
    await req<void>("DELETE", "/api/session");
    gate.signedOut();
  },
  sessions: () => req<Session[]>("GET", "/api/sessions"),
  revokeSession: (id: string) => req<void>("DELETE", `/api/sessions/${id}`),
  // Author and tags travel inside `q` as operators (shared/query.ts). `parent`: only the notes
  // under that page, `space` in that Space; `none`: at the top, in no Space. Empty is left out.
  pagesNamed: (name: string) => req<NamedPages>("GET", `/api/notes/named?${params({ name })}`),
  list: (args: ListArgs) => req<Note[]>("GET", listPath(args)),
  /** How many notes the search finds, every page of them. */
  count: (q: string, space: string | null = null, records = false) =>
    req<{ count: number }>(
      "GET",
      `/api/notes/count?${params({ q, space, records, tz: timeZoneFor(q, timeZone()) })}`,
    ),
  /** The totals of a search, from `Name = formula` lines, overall and for each group. */
  totals: (...args: Parameters<typeof totalsPath>) => req<TotalsAnswer>("GET", totalsPath(...args)),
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
  templates: () => req<Template[]>("GET", "/api/templates"),
  recurring: () => req<RecurringRule[]>("GET", "/api/recurring"),
  /** The note a recurring note's `next` is for, made now; `next` moves on. */
  runRecurringNow: (id: string) => req<{ created: Note[] }>("POST", `/api/recurring/${id}/run`),
  /** Moves a recurring note's `next` one cycle on without making a note; answers the template. */
  skipRecurring: (id: string) => req<Note>("POST", `/api/recurring/${id}/skip`),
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
  propertyHistory: (...args: Parameters<typeof historyPath>) =>
    req<PropertyChange[]>("GET", historyPath(...args)),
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
    req<ExportArchive>("GET", exportPath(q, history, deleted), undefined, {}, ARCHIVE_MS),
  importLimits: () => req<ImportLimits>("GET", "/api/import"),
  importArchive: (archive: unknown) =>
    req<ImportResult>("POST", "/api/import", archive, {}, ARCHIVE_MS),
};
