// The activity log: every write to the scratchpad, recorded with who made it, when, what it
// touched, and what undoing it needs; how its entries group into sessions and what each is called.
// Pure, safe for the PWA too.
import { type Origin, originOf } from "@/modules/access/domain/author";
import type { LinkedNote, NoteDiff } from "@/shared/domain/domain";
import { activity as words } from "@/shared/i18n/en/activity";

type Words = typeof words;

/** Every write the activity log records. */
export const ACTIVITY_ACTIONS = [
  "note.create",
  "note.import",
  "note.edit",
  "note.delete",
  "note.restore",
  "note.purge",
  "note.share",
  "note.unshare",
  "note.pin",
  "note.unpin",
  "view.create",
  "view.update",
  "view.delete",
  "view.restore",
  "view.purge",
] as const;

export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

/** A saved view's settings as they were before a change, so undoing can put them back. */
export type ViewSnapshot = {
  name: string;
  query: string;
  layout: string | null;
  options: Record<string, unknown>;
};

/** What undoing an activity entry needs beyond its target; null when the target is enough. */
export type ActivityDetail = {
  /** For `note.create` and `note.edit`: the revision written by this change. */
  revision_id?: number;
  /** For `note.edit` when the note moved pages: the page it was under before. */
  previous_parent_id?: string | null;
  /** For `view.update`: the view's name, query, layout and options before the change. */
  previous?: ViewSnapshot;
  /** For `note.unshare`: the note whose link had brought this one's in, which revokes it too. */
  via?: string;
  /** For `note.share`: the note was shared already, and its link got a new secret. */
  renewed?: boolean;
  /** For `note.share`: the note was shared already, and its link got a standard address. */
  address?: "standard";
};

/** One entry of the activity log (`GET /api/activity`). */
export type ActivityEntry = Origin & {
  id: number;
  created_at: string;
  /** Who made the write. */
  author: string;
  action: ActivityAction;
  /** The note's or view's id. */
  target: string;
  /** The note's title or the view's name now, in the trash too; null once deleted for good. */
  title: string | null;
  detail: ActivityDetail | null;
  /** When the change was marked reviewed; null until then. */
  reviewed_at: string | null;
};

/** A page a note was moved from or to; its title is null once deleted for good. */
export type MovedPage = Omit<LinkedNote, "title"> & { title: string | null };

/** `GET /api/activity/{id}`: an entry, and what it changed as far as the server still knows. */
export type ActivityChange = {
  entry: ActivityEntry;
  /** A note's creation or edit: its revision against the one before it. */
  diff: NoteDiff | null;
  /** A note moved to another page (null: the top). */
  move: { from: MovedPage | null; to: MovedPage | null } | null;
  /** A view's settings before and after (null once it is deleted for good). */
  view: { from: ViewSnapshot; to: ViewSnapshot | null } | null;
};

/** Why a change wasn't undone, as a person reads it. */
export const REVERT_REASONS = words.reasons;

/** Each is a `reason` of the API; the dictionaries word them all. */
export type RevertReason =
  | "changedSince"
  | "deletedForGood"
  | "inTrash"
  | "noEarlierVersion"
  | "linkGone"
  | "linkExposed"
  | "pageGone"
  | "pinLimit"
  | "nameTaken";

/** A change left as it is, for a person to undo by hand: why, and what it did. */
export type RevertConflict = ActivityChange & {
  reason: RevertReason;
  message: string;
  /** With `changedSince`: whose later change undoing would have overwritten, and when it was. */
  changed: { author: string; at: string } | null;
};

/** `POST /api/activity/revert`. */
export type RevertResult = { reverted: ActivityEntry[]; needs_hand: RevertConflict[] };

/** Who the log says emptied the trash of what expired: the server itself. */
export const SERVER_AUTHOR = "system";

/** An agent is any author but the human, and the server itself. */
export const isAgent = (author: string) => author !== "human" && author !== SERVER_AUTHOR;

/** Two of an author's changes further apart than this are in two sessions. */
export const SESSION_GAP_MS = 30 * 60_000;

/** One author's changes made together from one place, newest first. */
export type ActivitySession = Origin & {
  author: string;
  /** When its first change was made. */
  started_at: string;
  /** When its latest change was made. */
  ended_at: string;
  entries: ActivityEntry[];
};

/**
 * Entries as sessions, the latest first: one author's from one origin, with no gap over
 * SESSION_GAP_MS. Each is apart, however their changes interleave.
 */
export function sessionsOf(entries: readonly ActivityEntry[]): ActivitySession[] {
  const newestFirst = [...new Map(entries.map((e) => [e.id, e])).values()].toSorted(
    (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id,
  );
  const sessions: ActivitySession[] = [];
  const latest = new Map<string, ActivitySession>();
  for (const e of newestFirst) {
    const from = originOf(e);
    const key = JSON.stringify([e.author, ...Object.values(from)]);
    const open = latest.get(key);
    if (open && Date.parse(open.started_at) - Date.parse(e.created_at) <= SESSION_GAP_MS) {
      open.entries.push(e);
      open.started_at = e.created_at;
      continue;
    }
    const session = {
      author: e.author,
      ...from,
      started_at: e.created_at,
      ended_at: e.created_at,
      entries: [e],
    };
    sessions.push(session);
    latest.set(key, session);
  }
  return sessions;
}

/**
 * Of a log read from its newest entry, and not yet to its end: those in sessions read whole. What
 * is older may still belong to the sessions at the end.
 */
export function inWholeSessions(entries: readonly ActivityEntry[]): ActivityEntry[] {
  const sessions = sessionsOf(entries);
  const end = Math.min(...sessions.map((s) => Date.parse(s.started_at)));
  const cut = new Set(
    sessions
      .filter((s) => Date.parse(s.started_at) - end <= SESSION_GAP_MS)
      .flatMap((s) => s.entries),
  );
  return entries.filter((e) => !cut.has(e));
}

export const isViewChange = (entry: Pick<ActivityEntry, "action">) =>
  entry.action.startsWith("view.");

/** A change in words, in parts: `Edited`, `"Plan"` (or `a note`, its name gone), and how. */
export function changeWords(
  entry: Pick<ActivityEntry, "action" | "detail" | "title">,
  t: Words = words,
) {
  const [verb, how] = t.verbs[entry.action];
  const moved =
    entry.action === "note.edit" &&
    entry.detail?.revision_id === undefined &&
    entry.detail?.previous_parent_id !== undefined;
  const renewed = entry.action === "note.share" && entry.detail?.renewed === true;
  const named = entry.title === null ? null : entry.title || t.untitled;
  const readdressed = entry.action === "note.share" && entry.detail?.address !== undefined;
  return {
    verb: moved ? t.moved : renewed ? t.renewed : readdressed ? t.readdressed : verb,
    named,
    how,
  };
}

/** A change in words: `Edited "Plan"`. */
export function changeName(
  entry: Pick<ActivityEntry, "action" | "detail" | "title">,
  t: Words = words,
) {
  const { verb, named, how } = changeWords(entry, t);
  const what = named !== null ? `"${named}"` : isViewChange(entry) ? t.nameGone : t.aNote;
  return [verb, what, how].filter(Boolean).join(" ");
}

/** Changes' names by their ids, each its own among them: `Edited "Plan" (2 of 3)`. */
export function changeNames(
  entries: readonly ActivityEntry[],
  t: Words = words,
): ReadonlyMap<number, string> {
  const alike = Map.groupBy(entries, (e) => changeName(e, t));
  return new Map(
    [...alike].flatMap(([name, same]) =>
      same.map((e, i) => [e.id, same.length > 1 ? t.numbered(name, i + 1, same.length) : name]),
    ),
  );
}

/** Nothing undoes deleting for good. */
export const canRevert = ({ action }: Pick<ActivityEntry, "action">) =>
  action !== "note.purge" && action !== "view.purge";

const shown = (value: unknown, t: Words) =>
  value === undefined || value === null || value === ""
    ? t.none
    : typeof value === "string"
      ? value
      : JSON.stringify(value);

/** What a change did to a note's page and a view's settings: each with its value before and after. */
export function fieldsOf({ move, view }: Pick<ActivityChange, "move" | "view">, t: Words = words) {
  const fields: Record<string, { from: string; to: string }> = {};
  const add = (name: string, from: unknown, to: unknown) => {
    const was = shown(from, t);
    const is = shown(to, t);
    if (was !== is) fields[name] = { from: was, to: is };
  };
  if (move) {
    const page = (p: typeof move.from) => (p ? (p.title ?? t.pageDeleted) : t.top);
    add(t.fields.page, page(move.from), page(move.to));
  }
  if (view?.to) {
    const { from, to } = view;
    add(t.fields.name, from.name, to.name);
    add(t.fields.search, from.query, to.query);
    add(t.fields.layout, from.layout, to.layout);
    for (const key of new Set([...Object.keys(from.options), ...Object.keys(to.options)]))
      add(key, from.options[key], to.options[key]);
  }
  return fields;
}
