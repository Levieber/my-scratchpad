// What the app reads from the server, cached by TanStack Query: one client, its keys, and how
// it retries. Reads only: every write to a note goes through the outbox (offline/ui/helpers/outbox.ts), which
// settles into this cache.
import { CancelledError, QueryCache, QueryClient } from "@tanstack/react-query";

import { isApiError, type Note, Offline, Unauthorized } from "@/app/ui/helpers/api";
import { handleRead } from "@/app/ui/helpers/failures";
import { askAgain, dropReads, endRead, watchLate } from "@/app/ui/helpers/late-reads";
import { timeZone } from "@/app/ui/helpers/time-zone";
import { type Computing, NO_COMPUTING } from "@/modules/blocks/ui/helpers/computing";
import type { PlaygroundInput } from "@/modules/docs/domain/playground";
import { type Search, settledSearch } from "@/modules/offline/ui/helpers/found";
import { withSettled, withSettledUnder } from "@/modules/offline/ui/helpers/pending";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import { today } from "@/shared/domain/time-zone";
import { logError } from "@/shared/ui/helpers/error-log";
import { failedFor, readAnswered, readFailed, watchReads } from "@/shared/ui/helpers/failed-reads";

// Every key starts with the server, so a cache never answers for another one.
const server = location.origin;

export const keys = {
  /** Everything read from this server. */
  all: [server] as const,
  notes: [server, "notes"] as const,
  list: (
    q: string,
    limit: number,
    space: string | null = null,
    zone?: string,
    sort?: string,
    records = false,
    computing: Computing = NO_COMPUTING,
  ) =>
    [
      server,
      "notes",
      "list",
      q,
      limit,
      space,
      ...(zone || sort || records || computing.formula.length ? [zone ?? null] : []),
      ...(sort || records || computing.formula.length ? [sort ?? null] : []),
      ...(records ? ["records"] : []),
      ...(computing.formula.length ? [computing.formula, computing.input] : []),
      // `history("this", …)` answers by note, so the same block in two notes is two reads.
      ...(computing.this ? [{ this: computing.this }] : []),
    ] as const,
  /** How many notes a search finds, every page of them. */
  count: (q: string | null, space: string | null = null, records = false) =>
    [server, "notes", "count", q, space, ...(records ? ["records"] : [])] as const,
  /** The totals of a search: its formulas and grouping. */
  totals: (
    q: string | null,
    space: string | null,
    lines: readonly string[],
    group: string | null,
    zone: string | null,
    computing: Computing = NO_COMPUTING,
    sort?: string,
  ) =>
    [
      server,
      "notes",
      "totals",
      q,
      space,
      lines,
      group,
      zone,
      ...(computing.formula.length || computing.input.length
        ? [computing.formula, computing.input]
        : []),
      ...(sort ? [sort] : []),
      ...(computing.this ? [{ this: computing.this }] : []),
    ] as const,
  /** How a property of the note `from` names changed, as a `pad-history` block asks. */
  propertyHistory: (host: string, block: object) =>
    [server, "notes", "property-history", host, block] as const,
  sessions: [server, "sessions"] as const,
  grants: [server, "oauth", "grants"] as const,
  redirects: [server, "oauth", "redirects"] as const,
  authorization: (query: string) => [server, "oauth", "authorization", query] as const,
  /** The id of the note a title names, as links go by it. */
  named: (title: string | null) => [server, "notes", "named", title] as const,
  note: (id: string | null) => [server, "notes", "one", id] as const,
  /** The notes under a page (`none`: at the top); with `pages`, only those that are pages. */
  children: (parent: string, pages = false, sort?: string) =>
    [
      server,
      "notes",
      "children",
      parent,
      ...(pages ? ["pages"] : []),
      ...(sort ? [sort] : []),
    ] as const,
  /** The notes linking to a note. */
  backlinks: (id: string | null) => [server, "notes", "backlinks", id] as const,
  /** The links in a note, each with the note it names or null. */
  links: (id: string | null) => [server, "notes", "links", id] as const,
  /** The pages whose words start with `text`, for `in:` in the search box. */
  pageChoices: (text: string | null) => [server, "notes", "pages", text] as const,
  linkChoices: (text: string | null) => [server, "notes", "link-choices", text] as const,
  noteLinkSearch: (q: string, space: string | null) =>
    [server, "notes", "link-search", q, space] as const,
  /** A note's title, or null for an id no note has: what an `in:` chip shows. */
  title: (id: string | null) => [server, "notes", "title", id] as const,
  /** The pages above a note under `parent`, from the top down. */
  path: (id: string | null, parent: string | null) =>
    [server, "notes", "path", id, parent] as const,
  revisions: (id: string) => [server, "revisions", id] as const,
  /** What revision `to` changed, as it was at `at` (its updated_at). */
  diff: (id: string, to: number | null, at: string | null) =>
    [server, "revisions", id, "diff", to, at] as const,
  /** A revision whole, as it was at `at` (its updated_at). */
  revision: (id: string, rev: number | null, at: string | null) =>
    [server, "revisions", id, rev, at] as const,
  /** The account's files. */
  files: [server, "files"] as const,
  tags: [server, "tags"] as const,
  properties: [server, "properties"] as const,
  views: [server, "views"] as const,
  pins: [server, "pins"] as const,
  spaces: [server, "spaces"] as const,
  templates: [server, "templates"] as const,
  onboarding: [server, "onboarding"] as const,
  recurring: [server, "recurring"] as const,
  shares: [server, "shares"] as const,
  /** The trash. */
  trash: [server, "trash"] as const,
  docs: (q: string) => [server, "docs", "list", q] as const,
  componentPreviews: (name: string) => [server, "components", name, "previews"] as const,
  playground: (input: PlaygroundInput, zone: string | undefined) =>
    [server, "docs", "playground", input, zone] as const,
  docsPage: (name: string) => [server, "docs", "page", name] as const,
  /** Recent activity entries, used to show who deleted an item in Trash. */
  activity: [server, "activity"] as const,
  /** The agents' changes, every page read so far. */
  agentActivity: [server, "activity", "agents"] as const,
  unreviewed: [server, "activity", "unreviewed"] as const,
  /** What a change did, as it was at `at` (an edit made again within the window moves it). */
  change: (id: number, at: string) => [server, "activity", "change", id, at] as const,
  sharePreviews: [server, "shares", "preview"] as const,
  /** A note's link and what its embedded views would share with it. */
  sharePreview: (id: string) => [server, "shares", "preview", id] as const,
  /** A shared note as a visitor reads it. */
  shared: (token: string) => [server, "shared", token] as const,
  /** The server's build. */
  health: [server, "health"] as const,
  /** What an import may send; absent from a server that can't import. */
  importLimits: [server, "import"] as const,
};

/** How often what others write (agents, the CLI) shows up while the page is visible. */
export const POLL_MS = 5000;

/** The `meta` of a read whose own component says why it failed, so no toast repeats it. */
export const SAYS_WHY = { saysWhy: true };

/** How many times a read is asked before it counts as failed. */
const TRIES = 3;

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    // A server failure is told once, by the notice that stands where its content would be
    // (failed-reads.ts), not also by a toast at every poll; a refusal of the request is still the
    // person's to read. Two exceptions say so on the screen themselves: a note that doesn't exist,
    // until dismissed (editor/ui/hooks/editor.hook.ts), and a read marked `SAYS_WHY`.
    onError: (error, query) => {
      // A read the app dropped because a write landed (`settle`) is asked again: no failure, unless
      // the server had failed it as often as it takes to give up, which saves would else hide.
      const e = error instanceof CancelledError ? failedFor(query, TRIES) : error;
      if (!e) return;
      endRead(query);
      readFailed(query, e);
      if (isApiError(e, "noteNotFound") || query.meta?.["saysWhy"]) logError(e, "read", true);
      else handleRead(e);
    },
    onSuccess: (_data, query) => {
      readAnswered(query);
      readLanded(query);
    },
  }),
  defaultOptions: {
    queries: {
      // Asking again can't help without a connection or a token; the poll tries later anyway.
      retry: (failures, e) =>
        !(e instanceof Unauthorized || e instanceof Offline) && failures < TRIES - 1,
      // Offline, the service worker still answers from its cache (public/sw.js); navigator.onLine
      // is no reason to stop asking.
      networkMode: "always",
    },
    // A failure goes back to the person through the mutation's own onError (rolled back, or
    // worded by the form); not every refusal is an error to log.
    mutations: { networkMode: "always" },
  },
});

watchReads(queryClient);
watchLate(queryClient);

/** A note any list read so far holds, for when the server can't be asked. */
export const listedNote = (id: string) =>
  ["list", "children"]
    .flatMap((kind) => queryClient.getQueriesData<Note[]>({ queryKey: [...keys.notes, kind] }))
    .flatMap(([, list]) => list ?? [])
    .find((n) => n.id === id);

/** A note as this device read it already: open, or in a list. */
export const cachedNote = (id: string) =>
  queryClient.getQueryData<Note>(keys.note(id)) ?? listedNote(id);

/** A search as the notes waiting here are matched with it (offline/ui/helpers/found.ts). */
export const searchHere = (
  q: string,
  space: string | null = null,
  { zone, ...rest }: Partial<Omit<Search, "q" | "space" | "today">> & { zone?: unknown } = {},
): Search => {
  const day = today(typeof zone === "string" ? zone : timeZone());
  return { q, space, today: day, read: cachedNote, ...rest };
};

/** The search a list's key is of, by the places `keys.list` gives its parts. */
const searchOf = ([, , , q, limit, space, zone, sort, records]: ReturnType<typeof keys.list>) =>
  searchHere(q, space, {
    zone,
    limit,
    sort: typeof sort === "string" ? sort : undefined,
    records: records === "records",
  });

/** Puts a write that landed in the lists of notes read before it, or only in that of `query`. */
function settleLists(outcome: Outcome, query?: object) {
  const predicate = (each: object) => !query || each === query;
  const put = (
    queryKey: readonly unknown[],
    settled: (list: Note[], key: readonly unknown[]) => Note[],
  ) => {
    for (const [key, list] of queryClient.getQueriesData<Note[]>({ queryKey, predicate }))
      if (list) queryClient.setQueryData(key, settled(list, key));
  };
  put([...keys.notes, "list"], (list, key) =>
    settledSearch(list, outcome, searchOf(key as ReturnType<typeof keys.list>)),
  );
  put([...keys.notes, "children"], (list, key) => withSettledUnder(list, String(key[3]), outcome));
  put(keys.pins, (pins) => withSettled(pins, outcome, false));
}

/** A read was answered. One let finish while writes landed gets them, and is asked again. */
function readLanded(query: object) {
  const landed = endRead(query);
  if (!landed) return;
  for (const outcome of landed) settleLists(outcome, query);
  askAgain(queryClient, query);
}

/**
 * A save or delete the server accepted, in the cache at once: the outbox forgets the entry the
 * moment it lands, so without this the list would show the note as it was until the next poll.
 * A read already under way started before the write and would bring the old note back: it is
 * dropped (cancelled, keeping what is cached), and the sync run's end asks again.
 */
export function settle(outcome: Outcome) {
  for (const queryKey of [keys.notes, keys.pins, keys.spaces])
    void dropReads(queryClient, queryKey, outcome);
  settleLists(outcome);
  const { sent, note } = outcome;
  if (note) {
    if (note.id !== sent.id) queryClient.removeQueries({ queryKey: keys.note(sent.id) });
    queryClient.setQueryData(keys.note(note.id), note);
  } else if (sent.op === "delete") queryClient.removeQueries({ queryKey: keys.note(sent.id) });
}
