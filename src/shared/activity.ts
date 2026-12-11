// The activity log: every write to the scratchpad, recorded with who made it, when, what it
// touched, and what undoing it needs; how its entries group into sessions and what each is called.
// Pure, safe for the PWA too.
import type { LinkedNote, NoteDiff } from "./domain";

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
};

/** One entry of the activity log (`GET /api/activity`). */
export type ActivityEntry = {
  id: number;
  created_at: string;
  /** Who made the write (`X-Pad-Author`, default `human`). */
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
export const REVERT_REASONS = {
  changedSince: "It was changed again since: undo this one by hand",
  deletedForGood:
    "It was deleted for good, which can't be reverted: only a backup still has it (docs/backups.md)",
  inTrash: "It is in Recently deleted: restore it first",
  noEarlierVersion: "The scratchpad has no version from before this change",
  linkGone: "The link that brought it in is gone: share this one by hand",
  pageGone: "The page it was under is gone, or is under it now",
  pinLimit: "Every pin is taken: unpin a note first",
  nameTaken: "Another view has its name now",
} as const;

export type RevertReason = keyof typeof REVERT_REASONS;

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

/** One author's changes made together, newest first. */
export type ActivitySession = {
  author: string;
  /** When its first change was made. */
  started_at: string;
  /** When its latest change was made. */
  ended_at: string;
  entries: ActivityEntry[];
};

/**
 * Entries as sessions, the latest first: one author's, with no gap over SESSION_GAP_MS. Each
 * author's are apart, however their changes interleave.
 */
export function sessionsOf(entries: readonly ActivityEntry[]): ActivitySession[] {
  const newestFirst = [...new Map(entries.map((e) => [e.id, e])).values()].toSorted(
    (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id,
  );
  const sessions: ActivitySession[] = [];
  const latest = new Map<string, ActivitySession>();
  for (const e of newestFirst) {
    const open = latest.get(e.author);
    if (open && Date.parse(open.started_at) - Date.parse(e.created_at) <= SESSION_GAP_MS) {
      open.entries.push(e);
      open.started_at = e.created_at;
      continue;
    }
    const session = {
      author: e.author,
      started_at: e.created_at,
      ended_at: e.created_at,
      entries: [e],
    };
    sessions.push(session);
    latest.set(e.author, session);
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

/** What was done, then (for some) how, around what it was done to. */
const VERBS: Record<ActivityAction, [verb: string, how?: string]> = {
  "note.create": ["Created"],
  "note.import": ["Imported"],
  "note.edit": ["Edited"],
  "note.delete": ["Deleted"],
  "note.restore": ["Restored"],
  "note.purge": ["Deleted", "for good"],
  "note.share": ["Shared"],
  "note.unshare": ["Stopped sharing"],
  "note.pin": ["Pinned"],
  "note.unpin": ["Unpinned"],
  "view.create": ["Created the view"],
  "view.update": ["Changed the view"],
  "view.delete": ["Deleted the view"],
  "view.restore": ["Restored the view"],
  "view.purge": ["Deleted the view", "for good"],
};

/** A change in words, in parts: `Edited`, `"Plan"` (or `a note`, its name gone), and how. */
export function changeWords(entry: Pick<ActivityEntry, "action" | "detail" | "title">) {
  const [verb, how] = VERBS[entry.action];
  const moved =
    entry.action === "note.edit" &&
    entry.detail?.revision_id === undefined &&
    entry.detail?.previous_parent_id !== undefined;
  const named = entry.title === null ? null : entry.title || "Untitled";
  return { verb: moved ? "Moved" : verb, named, how };
}

/** A change in words: `Edited "Plan"`. */
export function changeName(entry: Pick<ActivityEntry, "action" | "detail" | "title">) {
  const { verb, named, how } = changeWords(entry);
  const what =
    named !== null ? `"${named}"` : isViewChange(entry) ? "(its name is gone)" : "a note";
  return [verb, what, how].filter(Boolean).join(" ");
}

/** Changes' names by their ids, each its own among them: `Edited "Plan" (2 of 3)`. */
export function changeNames(entries: readonly ActivityEntry[]): ReadonlyMap<number, string> {
  const alike = Map.groupBy(entries, changeName);
  return new Map(
    [...alike].flatMap(([name, same]) =>
      same.map((e, i) => [e.id, same.length > 1 ? `${name} (${i + 1} of ${same.length})` : name]),
    ),
  );
}

/** Nothing undoes deleting for good. */
export const canRevert = ({ action }: Pick<ActivityEntry, "action">) =>
  action !== "note.purge" && action !== "view.purge";

const shown = (value: unknown) =>
  value === undefined || value === null || value === ""
    ? "none"
    : typeof value === "string"
      ? value
      : JSON.stringify(value);

/** What a change did to a note's page and a view's settings: each with its value before and after. */
export function fieldsOf({ move, view }: Pick<ActivityChange, "move" | "view">) {
  const fields: Record<string, { from: string; to: string }> = {};
  const add = (name: string, from: unknown, to: unknown) => {
    const was = shown(from);
    const is = shown(to);
    if (was !== is) fields[name] = { from: was, to: is };
  };
  if (move) {
    const page = (p: typeof move.from) => (p ? (p.title ?? "a page deleted since") : "the top");
    add("page", page(move.from), page(move.to));
  }
  if (view?.to) {
    const { from, to } = view;
    add("name", from.name, to.name);
    add("search", from.query, to.query);
    add("layout", from.layout, to.layout);
    for (const key of new Set([...Object.keys(from.options), ...Object.keys(to.options)]))
      add(key, from.options[key], to.options[key]);
  }
  return fields;
}
