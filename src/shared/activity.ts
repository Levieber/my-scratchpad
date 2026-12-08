// The activity log: every write to the scratchpad, recorded with who made it, when, what it
// touched, and what undoing it needs. Pure types and action names, safe for the PWA too.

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

/** What each write did, as a client says it after the author's name ("agent edited …"). */
export const ACTIVITY_VERBS: Record<ActivityAction, string> = {
  "note.create": "created",
  "note.import": "imported",
  "note.edit": "edited",
  "note.delete": "deleted",
  "note.restore": "restored",
  "note.purge": "purged",
  "note.share": "shared",
  "note.unshare": "stopped sharing",
  "note.pin": "pinned",
  "note.unpin": "unpinned",
  "view.create": "saved the view",
  "view.update": "changed the view",
  "view.delete": "deleted the view",
  "view.restore": "restored the view",
  "view.purge": "purged the view",
};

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
  detail: ActivityDetail | null;
  /** When the change was marked reviewed; null until then. */
  reviewed_at: string | null;
};
